import express from 'express';

// Keep image allowances on the write endpoints only; see REQUEST_BODY_LIMITS.md.
export const requestBody = express.Router();
requestBody.use('/api/v1/auth',
  express.json({limit: '32kb'}), express.urlencoded({extended: true, limit: '32kb'}));

const imageJson = express.json({limit: '2mb'});
const imageForm = express.urlencoded({extended: true, limit: '2mb'});
requestBody.post(['/api/v1/learning/my-words', '/api/v1/sign-collections/:id/personal-words'], imageJson, imageForm);
requestBody.patch(['/api/v1/learning/my-words/:id', '/api/v1/sign-collections/:id/personal-words/:wordId'], imageJson, imageForm);
// TEST-line only (Quay demo): base64 video up to 8 MiB binary (demo-recording.routes MAX_BYTES).
requestBody.post('/api/v1/demo-recordings', express.json({limit: '12mb'}));
requestBody.use(express.json({limit: '1mb'}), express.urlencoded({extended: true, limit: '1mb'}));
