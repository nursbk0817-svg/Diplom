const MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
let loading: Promise<void> | null = null;
let faceapi: typeof import('face-api.js') | null = null;
export async function loadFaceModels() {
  if (!loading) loading = (async () => {
    faceapi = await import('face-api.js');
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]);
  })().catch(error => { loading = null; faceapi = null; throw error; });
  await loading;
}
export async function captureFaceDescriptor(video: HTMLVideoElement) {
  await loadFaceModels();
  if (!faceapi) throw new Error('Face ID моделі жүктелмеді.');
  const result = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptor();
  if (!result) throw new Error('Бет анықталмады. Камераға тіке қарап, жарықты дұрыстаңыз.');
  return Array.from(result.descriptor);
}
