import { v2 as cloudinary } from "cloudinary";
import fs from "fs";

// Wrap config in a function so it runs at runtime
const getCloudinary = () => {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  return cloudinary;
};

const uploadOnCloudnary = async (localFilePath) => {
  try {
    if (!localFilePath) return null;

    const cloud = getCloudinary(); // Config runs here at runtime

    const response = await cloud.uploader.upload(localFilePath, {
      resource_type: "auto",
    });

    fs.unlinkSync(localFilePath); // remove local temp file
    return response;
  } catch (error) {
    console.error("Cloudinary Upload Error:", error);
    fs.unlinkSync(localFilePath);
    return null;
  }
};

export { uploadOnCloudnary };
