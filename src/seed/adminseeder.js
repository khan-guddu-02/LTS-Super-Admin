import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import User from "../models/user.model.js";
import connectDB from "../config/db/db.js";

const createSuperAdmin = async () => {
  try {
    await connectDB();

    const existingAdmin = await User.findOne({
      role: "SUPER_ADMIN",
      isDeleted: false,
    });

    if (existingAdmin) {
      console.log("Super Admin already exists.");
      process.exit(0);
    }

    const superAdmin = await User.create({
      fullName: "Super Admin",
      email: "admin@gmail.com",
      phone: "9876543210",
      password: "Admin@123",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    });

    console.log(" Super Admin Created Successfully");
    console.log({
      id: superAdmin._id,
      email: superAdmin.email,
      role: superAdmin.role,
    });

    process.exit(0);
  } catch (error) {
    console.error("========== FULL ERROR ==========");
    console.error(error);
    console.error("Stack:");
    console.error(error.stack);
    process.exit(1);
  }
};

createSuperAdmin();
