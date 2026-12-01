import sharp from "sharp";
import { HttpError } from "./http-security.ts";
import { photoStorageLimit, photoUploadLimit, type PhotoScope } from "./center-photos.ts";

const formats = { jpeg:"image/jpeg",png:"image/png",webp:"image/webp" };
const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);

function inputFormat(bytes:Buffer) {
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255) return "jpeg";
  if(bytes.subarray(0,8).equals(pngSignature)) return "png";
  if(bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP") return "webp";
}

export async function optimizeCenterPhoto(bytes:Buffer,contentType:string,scope:PhotoScope="center") {
  if (bytes.length>photoUploadLimit) throw new HttpError(413,"This image is too large. حجم الصورة كبير.");
  try {
    const format=inputFormat(bytes);
    if(!format||formats[format]!==contentType) throw new Error("Unsupported photo");
    const image=sharp(bytes,{limitInputPixels:50_000_000,failOn:"warning"});
    const metadata=await image.metadata();
    if (metadata.format!==format||(metadata.pages??1)>1)
      throw new Error("Unsupported photo");
    // A logo is shown small, so a 512px square bound is plenty; WebP keeps its transparency.
    const resized=scope==="logo"
      ? image.autoOrient().resize({width:512,height:512,fit:"inside",withoutEnlargement:true})
      : image.autoOrient().resize({width:1440,height:1000,fit:"inside",withoutEnlargement:true});
    const photo=await resized.clone().webp({quality:78}).toBuffer();
    if(photo.length<=photoStorageLimit) return photo;
    const compact=await image.autoOrient().resize({width:1000,height:700,fit:"inside",withoutEnlargement:true}).webp({quality:63}).toBuffer();
    if(compact.length<=photoStorageLimit) return compact;
  } catch {
    throw new HttpError(422,"Choose a valid JPEG, PNG, or WebP photo. اختار صورة JPEG أو PNG أو WebP سليمة.");
  }
  throw new HttpError(413,"Choose a smaller photo. اختار صورة حجمها أصغر.");
}
