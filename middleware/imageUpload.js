// Upload constraints shared by Eduvera image forms and API endpoints.
module.exports = Object.freeze({
  maxUploadBytes: 5 * 1024 * 1024,
  schoolLogoMaxBytes: 300 * 1024,
  personPhotoMaxBytes: 200 * 1024,
  allowedMimeTypes: Object.freeze(["image/jpeg", "image/png", "image/webp"]),
});
