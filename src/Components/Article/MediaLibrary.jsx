import React, { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import styled from "styled-components";
import { 
  FiUpload, FiImage, FiVideo, FiFile, FiTrash2, FiEdit3,
  FiDownload, FiSearch, FiFilter, FiGrid, FiList,
  FiPlay, FiPause, FiVolume2, FiMaximize2, FiCrop, FiZap, FiPlus, FiLink
} from "react-icons/fi";
import { media } from "./responsive";
import { useNotification } from "../../GlobalState";
import { describeUploadError } from "./uploadError";
import { videoPosterUrl } from "../../Utils/cloudinaryVideo";

// Must match controllers/upload.js. Checked before uploading so a phone doesn't
// send 100+ MB only to have the server reject it.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 100;
const ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES].join(',');

const precheckFile = (file) => {
  const isVideo = VIDEO_TYPES.includes(file.type);
  if (!isVideo && !IMAGE_TYPES.includes(file.type)) {
    return `${file.name}: unsupported format (${file.type || 'unknown'}). Use JPEG, PNG, GIF, WebP, SVG, MP4, MOV or WebM.`;
  }
  const maxMb = isVideo ? MAX_VIDEO_MB : MAX_IMAGE_MB;
  if (file.size > maxMb * 1024 * 1024) {
    return `${file.name} is ${(file.size / (1024 * 1024)).toFixed(1)} MB; ${isVideo ? 'videos' : 'images'} can be up to ${maxMb} MB.`;
  }
  return null;
};

const MediaContainer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  background: rgba(15, 15, 35, 0.8);
  color: white;
  position: relative;
`;

const MediaHeader = styled.div`
  padding: 1rem 1.5rem;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;

  /* Phones: title + buttons on one row, search full-width below. */
  ${media.phone} {
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
  }
`;

const SearchBar = styled.div`
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 0.5rem 1rem;
  margin: 0 1rem;
  flex: 1;

  ${media.phone} {
    order: 3;
    flex: 1 1 100%;
    margin: 0;
    min-height: 44px;
  }
`;

const SearchInput = styled.input`
  background: transparent;
  border: none;
  color: white;
  outline: none;
  margin-left: 0.5rem;
  flex: 1;
  
  &::placeholder {
    color: rgba(255, 255, 255, 0.5);
  }
`;

const ToolButton = styled(motion.button)`
  background: ${props => props.active ? 'rgba(102, 126, 234, 0.3)' : 'rgba(255, 255, 255, 0.1)'};
  border: 1px solid ${props => props.active ? '#5bb39e' : 'transparent'};
  color: white;
  padding: 0.5rem;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  touch-action: manipulation;

  ${media.hover} {
    &:hover {
      background: rgba(102, 126, 234, 0.2);
    }
  }

  ${media.phone} {
    min-width: 44px;
    min-height: 44px;
  }
`;

const ContentArea = styled.div`
  flex: 1;
  position: relative;
  overflow: hidden;

  /* Compact: the page scrolls, so a clipped pane would hide most items. */
  ${media.compact} {
    overflow: visible;
  }
`;

const DropOverlay = styled(motion.div)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(102, 126, 234, 0.1);
  border: 3px dashed #5bb39e;
  border-radius: 12px;
  margin: 1rem;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(10px);
  pointer-events: none;
`;

const DropZone = styled.div`
  border: 2px dashed rgba(255, 255, 255, 0.3);
  border-radius: 12px;
  padding: 3rem 2rem;
  margin: 1rem;
  text-align: center;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition: all 0.3s ease;
  
  &:hover {
    border-color: #5bb39e;
    background: rgba(102, 126, 234, 0.1);
  }
`;

const MediaGrid = styled.div`
  display: grid;
  grid-template-columns: ${props => props.viewMode === 'grid' ? 'repeat(auto-fill, minmax(200px, 1fr))' : '1fr'};

  /* Phones: two thumbnails per row instead of one 200px+ column. */
  ${media.phone} {
    grid-template-columns: ${props => props.viewMode === 'grid' ? 'repeat(auto-fill, minmax(140px, 1fr))' : '1fr'};
    gap: 0.75rem;
    padding: 0.75rem;
  }
  gap: 1rem;
  padding: 1rem;
  overflow-y: auto;
  flex: 1;
`;

const MediaItem = styled(motion.div)`
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  position: relative;
  height: fit-content;
  
  &:hover {
    border-color: #5bb39e;
    background: rgba(102, 126, 234, 0.1);
  }
`;

const MediaPreview = styled.div`
  width: 100%;
  height: ${props => props.viewMode === 'grid' ? '150px' : '80px'};
  background: linear-gradient(45deg, #5bb39e, #206a5d);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
`;

const MediaImage = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const VideoBadge = styled.div`
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-left: 3px;
  pointer-events: none;
`;

const MediaInfo = styled.div`
  padding: 1rem;
`;

const MediaTitle = styled.div`
  font-weight: 600;
  margin-bottom: 0.5rem;
  font-size: 0.875rem;
`;

const MediaMeta = styled.div`
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.6);
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const MediaActions = styled.div`
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  display: flex;
  gap: 0.25rem;
  opacity: 0;
  transition: opacity 0.3s ease;
  
  ${MediaItem}:hover & {
    opacity: 1;
  }

  /* Touch screens have no hover: without this, insert/delete are unreachable. */
  ${media.touch} {
    opacity: 1;
  }
`;

const ActionBtn = styled(motion.button)`
  background: rgba(0, 0, 0, 0.7);
  border: none;
  border-radius: 4px;
  color: white;
  padding: 0.25rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: manipulation;
  
  ${media.hover} {
    &:hover {
      background: rgba(102, 126, 234, 0.7);
    }
  }

  ${media.touch} {
    width: 36px;
    height: 36px;
    border-radius: 8px;
  }
`;

const MediaModal = styled(motion.div)`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  backdrop-filter: blur(10px);
`;

const ModalContent = styled(motion.div)`
  background: rgba(15, 15, 35, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 16px;
  max-width: 90%;
  max-height: 90%;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  ${media.phone} {
    width: 100%;
    max-width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    border: none;
    padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
    box-sizing: border-box;
  }
`;

const ModalHeader = styled.div`
  padding: 1rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

const FilterTabs = styled.div`
  display: flex;
  gap: 0.5rem;
  margin: 0 1rem;

  ${media.phone} {
    margin: 0.5rem 0 0;
    padding: 0 0.75rem;
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }
`;

const FilterTab = styled(motion.button)`
  background: ${props => props.active ? 'rgba(102, 126, 234, 0.3)' : 'transparent'};
  border: 1px solid ${props => props.active ? '#5bb39e' : 'rgba(255, 255, 255, 0.2)'};
  color: white;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.75rem;
  white-space: nowrap;
  flex-shrink: 0;
  
  ${media.hover} {
    &:hover {
      border-color: #5bb39e;
    }
  }

  ${media.phone} {
    min-height: 36px;
  }
`;

const UploadProgress = styled(motion.div)`
  position: absolute;
  top: 1rem;
  right: 1rem;
  background: rgba(0, 0, 0, 0.8);
  border: 1px solid rgba(102, 126, 234, 0.5);
  border-radius: 8px;
  padding: 1rem;
  z-index: 100;
  min-width: min(300px, calc(100vw - 2rem));
`;

const formatFileSize = (bytes) => {
  if (!bytes && bytes !== 0) return '';
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const cloudinaryResourceToMedia = (r) => {
  const name = r.display_name || r.filename || (r.public_id?.split('/').pop() ?? 'untitled');
  const type =
    r.resource_type === 'video' ? 'video' :
    r.resource_type === 'image' ? 'image' : 'document';
  return {
    id: r.public_id,
    cloudinaryId: r.public_id,
    type,
    name,
    url: r.secure_url || r.url,
    size: formatFileSize(r.bytes),
    uploaded: r.created_at ? new Date(r.created_at).toLocaleDateString() : '',
    tags: r.tags || []
  };
};

// The snippet that goes into the article body for a library item.
const mediaMarkdown = (media) => {
  if (media.type === 'image') return `![${media.alt || media.name}](${media.url})`;
  if (media.type === 'video') {
    // Ask Cloudinary for an MP4 rendition: iPhone uploads are .mov, which
    // only Safari plays. playsinline keeps iOS from forcing fullscreen.
    const mp4Url = media.url.replace(/\.(mov|webm|m4v)$/i, '.mp4');
    const poster = videoPosterUrl(media.url);
    return `<video controls playsinline preload="metadata"${poster ? ` poster="${poster}"` : ''} style="max-width:100%">\n  <source src="${mp4Url}" type="video/mp4">\n  Your browser does not support the video tag.\n</video>`;
  }
  return `[${media.name}](${media.url})`;
};

// navigator.clipboard needs a secure context and a user gesture; older iOS
// Safari lacks it, so fall back to a selected off-screen textarea.
const copyText = async (text) => {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* fall through */ }
  }
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:16px';
  document.body.appendChild(el);
  el.select();
  el.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  document.body.removeChild(el);
  return ok;
};

function MediaLibrary({ article, updateArticle, mediaAPI, onInserted }) {
  const notify = useNotification();
  const [viewMode, setViewMode] = useState('grid');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState([]);

  const [mediaLibrary] = mediaAPI?.mediaLibrary || [[]];
  // The library is fetched the first time this panel opens.
  const loadMedia = mediaAPI?.load;
  useEffect(() => {
    if (loadMedia) loadMedia();
  }, [loadMedia]);
  const mediaFiles = (mediaLibrary || []).map(cloudinaryResourceToMedia);

  const fileInputRef = useRef();

  // Properly handle drag and drop events
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileUpload(files);
    }
  }, []);

  const handleDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(true);
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    
    // Only hide overlay if we're leaving the container entirely
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragActive(false);
    }
  }, []);

  const handleFileUpload = async (files) => {
    if (!mediaAPI) {
      console.error('MediaLibrary: mediaAPI not available, cannot upload');
      return;
    }
    setUploading(true);
    setUploadProgress([]);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const problem = precheckFile(file);
      if (problem) {
        notify({ type: 'error', message: problem });
        setUploadProgress(prev => [...prev, { name: file.name, status: 'failed', progress: 0 }]);
        continue;
      }
      try {
        setUploadProgress(prev => [
          ...prev,
          { name: file.name, status: 'uploading', progress: 0 }
        ]);

        await mediaAPI.uploadFile(file, 'blog-articles');

        setUploadProgress(prev =>
          prev.map(item =>
            item.name === file.name
              ? { ...item, status: 'complete', progress: 100 }
              : item
          )
        );
      } catch (error) {
        const message = describeUploadError(error, file);
        console.error('[upload-debug] MediaLibrary', message, error);
        notify({ type: 'error', message });
        setUploadProgress(prev =>
          prev.map(item =>
            item.name === file.name
              ? { ...item, status: 'failed', progress: 0 }
              : item
          )
        );
      }
    }

    setTimeout(() => {
      setUploadProgress([]);
      setUploading(false);
    }, 3000);
  };

  const filteredMedia = mediaFiles.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         item.tags.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesFilter = filterType === 'all' || item.type === filterType;
    return matchesSearch && matchesFilter;
  });

  const insertMedia = (media) => {
    const content = article.content || '';
    const separator = content && !content.endsWith('\n\n') ? (content.endsWith('\n') ? '\n' : '\n\n') : '';
    updateArticle({ content: `${content}${separator}${mediaMarkdown(media)}\n` });
    setSelectedMedia(null);
    notify({ type: 'success', message: `Added "${media.name}" to the end of your article.` });
    onInserted?.();
  };

  const copyMediaLink = async (media) => {
    const ok = await copyText(mediaMarkdown(media));
    notify(ok
      ? { type: 'success', message: 'Copied. Paste it anywhere in your article.' }
      : { type: 'error', message: 'Could not copy. Use Insert instead.' });
  };

  const deleteMedia = async (item) => {
    if (!mediaAPI?.deleteMedia) return;
    try {
      const resourceType = item.type === 'video' ? 'video' : item.type === 'image' ? 'image' : 'raw';
      await mediaAPI.deleteMedia(item.id, resourceType);
    } catch (err) {
      const message = `Delete failed${err?.response?.status ? ` [${err.response.status}]` : ''}: ${err?.response?.data?.msg || err?.message || 'unknown error'}`;
      console.error('[media] ' + message, err);
      notify({ type: 'error', message });
    }
  };

  const renderMediaIcon = (type) => {
    switch (type) {
      case 'image': return <FiImage size={24} />;
      case 'video': return <FiVideo size={24} />;
      default: return <FiFile size={24} />;
    }
  };

  return (
    <MediaContainer
      onDrop={handleDrop}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <MediaHeader>
        <h3 style={{ margin: 0, fontSize: '1rem' }}>Media Library</h3>
        
        <SearchBar>
          <FiSearch size={16} color="rgba(255, 255, 255, 0.5)" />
          <SearchInput
            placeholder="Search media..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </SearchBar>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <ToolButton onClick={() => fileInputRef.current?.click()}>
            <FiUpload size={16} />
            Upload
          </ToolButton>
          
          <ToolButton 
            aria-label="Grid view"
            active={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
          >
            <FiGrid size={16} />
          </ToolButton>
          
          <ToolButton 
            aria-label="List view"
            active={viewMode === 'list'}
            onClick={() => setViewMode('list')}
          >
            <FiList size={16} />
          </ToolButton>
        </div>
      </MediaHeader>

      <FilterTabs>
        {[
          { id: 'all', label: 'All Files' },
          { id: 'image', label: 'Images' },
          { id: 'video', label: 'Videos' },
          { id: 'document', label: 'Documents' }
        ].map(filter => (
          <FilterTab
            key={filter.id}
            active={filterType === filter.id}
            onClick={() => setFilterType(filter.id)}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            {filter.label}
          </FilterTab>
        ))}
      </FilterTabs>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => handleFileUpload(Array.from(e.target.files))}
      />

      <ContentArea>
        {/* Drag and Drop Overlay */}
        <AnimatePresence>
          {isDragActive && (
            <DropOverlay
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <FiUpload size={64} style={{ color: '#5bb39e', marginBottom: '1rem' }} />
              <h2 style={{ margin: 0, marginBottom: '0.5rem', color: '#5bb39e' }}>
                Drop files here to upload
              </h2>
              <p style={{ margin: 0, opacity: 0.7 }}>
                Images, videos, PDFs, and documents supported
              </p>
            </DropOverlay>
          )}
        </AnimatePresence>

        {/* Upload Progress */}
        <AnimatePresence>
          {uploading && uploadProgress.length > 0 && (
            <UploadProgress
              initial={{ opacity: 0, x: 300 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 300 }}
            >
              <h4 style={{ margin: '0 0 1rem 0', color: '#5bb39e' }}>Uploading files...</h4>
              {uploadProgress.map((item, index) => (
                <div key={index} style={{ marginBottom: '0.5rem' }}>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    marginBottom: '0.25rem'
                  }}>
                    <span style={{ fontSize: '0.75rem', opacity: 0.8 }}>{item.name}</span>
                    <span style={{ 
                      fontSize: '0.625rem',
                      color: item.status === 'complete' ? '#5bb39e' : 
                             item.status === 'failed' ? '#ef4444' : '#5bb39e'
                    }}>
                      {item.status === 'complete' ? 'Complete' : 
                       item.status === 'failed' ? 'Failed' : 'Uploading...'}
                    </span>
                  </div>
                  <div style={{
                    width: '100%',
                    height: '4px',
                    background: 'rgba(255, 255, 255, 0.1)',
                    borderRadius: '2px',
                    overflow: 'hidden'
                  }}>
                    <div style={{
                      width: item.status === 'complete' ? '100%' : 
                             item.status === 'failed' ? '0%' : '60%',
                      height: '100%',
                      background: item.status === 'complete' ? '#5bb39e' : 
                                 item.status === 'failed' ? '#ef4444' : '#5bb39e',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>
                </div>
              ))}
            </UploadProgress>
          )}
        </AnimatePresence>

        {mediaFiles.length === 0 ? (
          <DropZone
            onClick={() => fileInputRef.current?.click()}
          >
            <FiUpload size={48} style={{ marginBottom: '1rem', opacity: 0.6 }} />
            <h3>Drop files here or click to upload</h3>
            <p style={{ opacity: 0.7, margin: '0.5rem 0' }}>
              Images up to {MAX_IMAGE_MB} MB · MP4, MOV or WebM videos up to {MAX_VIDEO_MB} MB
            </p>
            <p style={{ fontSize: '0.75rem', opacity: 0.5 }}>
              Max file size: 100MB
            </p>
          </DropZone>
        ) : (
          <MediaGrid viewMode={viewMode}>
            {filteredMedia.map((media) => (
              <MediaItem
                key={media.id}
                viewMode={viewMode}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                whileHover={{ y: -4 }}
                onClick={() => setSelectedMedia(media)}
              >
                <MediaPreview viewMode={viewMode}>
                  {media.type === 'image' ? (
                    <MediaImage 
                      src={media.url} 
                      alt={media.name}
                      onError={(e) => {
                        e.target.style.display = 'none';
                        e.target.nextSibling.style.display = 'flex';
                      }}
                    />
                  ) : media.type === 'video' && videoPosterUrl(media.url, 480) ? (
                    <>
                      <MediaImage src={videoPosterUrl(media.url, 480)} alt={media.name} loading="lazy" />
                      <VideoBadge aria-hidden="true"><FiPlay size={18} /></VideoBadge>
                    </>
                  ) : (
                    <div style={{ color: 'white', opacity: 0.8 }}>
                      {renderMediaIcon(media.type)}
                    </div>
                  )}
                  
                  <MediaActions>
                    <ActionBtn
                      aria-label="Insert into article"
                      title="Insert into article"
                      onClick={(e) => {
                        e.stopPropagation();
                        insertMedia(media);
                      }}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                    >
                      <FiPlus size={14} />
                    </ActionBtn>
                    <ActionBtn
                      aria-label="Copy markdown"
                      title="Copy markdown"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyMediaLink(media);
                      }}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                    >
                      <FiLink size={12} />
                    </ActionBtn>
                    <ActionBtn
                      aria-label="Delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteMedia(media);
                      }}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                    >
                      <FiTrash2 size={12} />
                    </ActionBtn>
                  </MediaActions>
                </MediaPreview>
                
                <MediaInfo>
                  <MediaTitle>{media.name}</MediaTitle>
                  <MediaMeta>
                    <span>{media.size}</span>
                    <span>{media.uploaded}</span>
                  </MediaMeta>
                  {media.tags && media.tags.length > 0 && (
                    <div style={{ marginTop: '0.5rem' }}>
                      {media.tags.map(tag => (
                        <span
                          key={tag}
                          style={{
                            fontSize: '0.625rem',
                            background: 'rgba(102, 126, 234, 0.2)',
                            color: '#5bb39e',
                            padding: '0.125rem 0.5rem',
                            borderRadius: '12px',
                            marginRight: '0.25rem'
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </MediaInfo>
              </MediaItem>
            ))}
          </MediaGrid>
        )}
      </ContentArea>

      {/* Media Modal */}
      <AnimatePresence>
        {selectedMedia && (
          <MediaModal onClick={() => setSelectedMedia(null)}>
            <ModalContent
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
            >
              <ModalHeader>
                <h3 style={{ margin: 0 }}>{selectedMedia.name}</h3>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <ToolButton onClick={() => insertMedia(selectedMedia)}>
                    <FiPlus size={16} />
                    Insert
                  </ToolButton>
                  <ToolButton aria-label="Copy markdown" onClick={() => copyMediaLink(selectedMedia)}>
                    <FiLink size={16} />
                  </ToolButton>
                  <ToolButton aria-label="Close preview" onClick={() => setSelectedMedia(null)}>
                    ×
                  </ToolButton>
                </div>
              </ModalHeader>
              
              <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                {selectedMedia.type === 'image' ? (
                  <img
                    src={selectedMedia.url}
                    alt={selectedMedia.name}
                    style={{ maxWidth: '100%', maxHeight: '500px', borderRadius: '8px' }}
                  />
                ) : selectedMedia.type === 'video' ? (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    poster={videoPosterUrl(selectedMedia.url) || undefined}
                    style={{ maxWidth: '100%', maxHeight: '500px', borderRadius: '8px' }}
                  >
                    <source src={selectedMedia.url} type="video/mp4" />
                  </video>
                ) : (
                  <div style={{ padding: '3rem' }}>
                    {renderMediaIcon(selectedMedia.type)}
                    <p style={{ marginTop: '1rem' }}>
                      {selectedMedia.name} • {selectedMedia.size}
                    </p>
                  </div>
                )}
              </div>
            </ModalContent>
          </MediaModal>
        )}
      </AnimatePresence>
    </MediaContainer>
  );
}

export default MediaLibrary;