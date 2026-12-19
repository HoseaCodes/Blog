// Turns a failed media upload into a message the author can act on — and that
// tells us which failure it was. The server already returns a specific `msg`
// (unsupported format, file too large, auth, Cloudinary); the editor used to
// drop it into console.error, which is invisible when publishing from a phone.
export function describeUploadError(error, file) {
  const status = error?.response?.status;
  const serverMsg = error?.response?.data?.msg || error?.response?.data?.message;
  const fileInfo = file
    ? `${file.name || 'file'} (${file.type || 'unknown type'}, ${(file.size / (1024 * 1024)).toFixed(1)} MB)`
    : 'file';

  let reason;
  if (serverMsg) reason = serverMsg;
  else if (!error?.response) reason = `no response from server (${error?.message || 'network error'})`;
  else reason = error?.message || 'unknown error';

  return `Upload failed${status ? ` [${status}]` : ''}: ${reason} — ${fileInfo}`;
}
