// Cloudinary renders a still from any video when the delivery URL ends in an
// image extension. so_1 takes the frame at 1s (frame 0 is often black), and
// c_limit + q_auto keep the JPEG small for phones.
const VIDEO_UPLOAD = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)\.[a-z0-9]+(\?.*)?$/i;

export const videoPosterUrl = (url, width = 1280) => {
  const m = typeof url === 'string' && url.match(VIDEO_UPLOAD);
  if (!m) return null;
  return `${m[1]}so_1,w_${width},c_limit,q_auto/${m[2]}.jpg`;
};

// Videos inserted before posters existed render as a blank box on iOS Safari
// until played. Give any Cloudinary <video> without a poster one at render.
export const addVideoPosters = (html) =>
  (html || '').replace(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi, (whole, attrs, inner) => {
    if (/\bposter\s*=/i.test(attrs)) return whole;
    const src = (attrs + inner).match(/\bsrc\s*=\s*"([^"]+)"/i);
    const poster = src && videoPosterUrl(src[1]);
    return poster ? `<video${attrs} poster="${poster}">${inner}</video>` : whole;
  });
