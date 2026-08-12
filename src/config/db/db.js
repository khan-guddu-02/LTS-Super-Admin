import mongoose from "mongoose";
const connectDb = async () => {
  try {
    const res = await mongoose.connect(
      `mongodb://localhost:27017/${process.env.MONGODB_URL}`,
    );
  } catch (error) {
    console.log("db connecting Error", error);
  }
};

export default connectDb;
