import multer from 'multer';
import { MAX_CHANGE_REQUEST_IMAGE_BYTES, MAX_CHANGE_REQUEST_IMAGES, isAllowedChangeRequestImage, sniffImageMime, } from '../lib/changeRequestImageStorage.js';
const uploadChangeRequestImages = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_CHANGE_REQUEST_IMAGE_BYTES,
        files: MAX_CHANGE_REQUEST_IMAGES,
        fields: 20,
        fieldSize: 100 * 1024,
    },
    fileFilter: (_req, file, cb) => {
        if (isAllowedChangeRequestImage(file.mimetype, file.originalname)) {
            cb(null, true);
        }
        else {
            cb(new Error('Only PNG, JPG, GIF, and WEBP images are allowed'));
        }
    },
});
/** Accepts up to five images in the `images` field; JSON requests pass through untouched. */
export function handleUploadChangeRequestImages(req, res, next) {
    uploadChangeRequestImages.array('images', MAX_CHANGE_REQUEST_IMAGES)(req, res, (err) => {
        if (!err) {
            const files = req.files ?? [];
            if (files.some((f) => !sniffImageMime(f.buffer))) {
                return res.status(400).json({ error: 'One of the files is not a valid PNG, JPG, GIF, or WEBP image' });
            }
            return next();
        }
        if (err && typeof err === 'object' && 'code' in err) {
            if (err.code === 'LIMIT_FILE_SIZE')
                return res.status(400).json({ error: 'Image too large (max 5 MB each)' });
            if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
                return res.status(400).json({ error: `Attach at most ${MAX_CHANGE_REQUEST_IMAGES} images` });
            }
        }
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload' });
    });
}
