import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import type * as Coco from '@tensorflow-models/coco-ssd';

const WASM_URL='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm';
const FACE_MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
let phoneModel:Promise<Coco.ObjectDetection>|null=null;
export function loadPhoneModel(){if(!phoneModel)phoneModel=(async()=>{await import('@tensorflow/tfjs');const coco=await import('@tensorflow-models/coco-ssd');return coco.load({base:'lite_mobilenet_v2'})})();return phoneModel}
export async function loadFaceLandmarker():Promise<FaceLandmarker>{const vision=await import('@mediapipe/tasks-vision');const files=await vision.FilesetResolver.forVisionTasks(WASM_URL);return vision.FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'GPU'},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:false,outputFacialTransformationMatrixes:false})}
export function gazeAway(landmarks:ReadonlyArray<{x:number;y:number;z:number}>|undefined){if(!landmarks||landmarks.length<478)return false;const eyes:[number,number,number][]=[[33,133,468],[362,263,473]];for(const [outer,inner,iris] of eyes){const a=landmarks[outer],b=landmarks[inner],p=landmarks[iris];const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(len2<.00001)return false;const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/len2;if(t<.16||t>.84)return true;const upper=landmarks[outer===33?159:386],lower=landmarks[outer===33?145:374];const vertical=(p.y-upper.y)/Math.max(.001,lower.y-upper.y);if(vertical<.12||vertical>.88)return true}return false}
