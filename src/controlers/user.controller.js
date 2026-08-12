import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";

//Create User
const createUser = asyncHandler(async (req, res) => {
  const {
    fullName,
    email,
    phone,
    password,
    role,
    status,
    permissions,
    target

  } = req.body;

  // Required Fields
  if (!fullName || !email || !phone || !password || !role) {
    throw new ApiError(400, "All required fields are mandatory");
  }

  // Only SUPER_ADMIN and ADMIN can create users
  if (req.user.role !== "SUPER_ADMIN" && req.user.role !== "ADMIN") {
    throw new ApiError(403, "You are not authorized to create users");
  }

  // ADMIN can create only TELECALLER
  if (req.user.role === "ADMIN" && role !== "TELECALLER") {
    throw new ApiError(403, "ADMIN can create only TELECALLER");
  }

  // SUPER_ADMIN can create  ADMIN and TELECALLER
  if (
    req.user.role === "SUPER_ADMIN" &&
    !["ADMIN", "TELECALLER"].includes(role)
  ) {
    throw new ApiError(
      400,
      "SUPER_ADMIN can create only ADMIN and TELECALLER"
    );
  }

  // Check Existing User
  const existingUser = await User.findOne({
    isDeleted: false,
    $or: [{ email: email.toLowerCase() }, { phone }],
  });

  if (existingUser) {
    if (existingUser.email === email.toLowerCase()) {
      throw new ApiError(409, "Email already exists");
    }

    if (existingUser.phone === phone) {
      throw new ApiError(409, "Phone number already exists");
    }
  }

  // Generate Custom User ID
  let prefix = "";

  if (role === "ADMIN") {
    prefix = "ADM";
  } else if (role === "TELECALLER") {
    prefix = "TC";
  }

  const lastUser = await User.findOne({ role })
    .sort({ createdAt: -1 })
    .select("userId");

  let sequence = 1;

  if (lastUser && lastUser.userId) {
    const lastNumber = parseInt(lastUser.userId.replace(prefix, ""));
    sequence = lastNumber + 1;
  }

  const userId = `${prefix}${String(sequence).padStart(3, "0")}`;

  // Create User
  const user = await User.create({
    userId,
    fullName,
    email: email.toLowerCase(),
    phone,
    password,
    role,
    status: status || "ACTIVE",
    permissions: permissions || [],
    target: target || 0,
    createdBy: req.user._id,
  });

  // Fetch Created User
  const createdUser = await User.findById(user._id).select(
    "-password -refreshToken -otp -otpExpireAt"
  );

  return res
    .status(201)
    .json(new ApiResponse(201, createdUser, "User created successfully"));
});

//get All Users
const getAllUsers = asyncHandler(async (req, res) => {
  let {
    page = 1,
    limit = 10,
    search = "",
    role,
    status,
    sort = "desc",
  } = req.query;

  page = Number(page);
  limit = Number(limit);

  const filter = {
    isDeleted: false,
  };

  // Search
  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { phone: { $regex: search, $options: "i" } },
    ];
  }

  // Role Filter
  if (role) {
    filter.role = role;
  }

  // Status Filter
  if (status) {
    filter.status = status;
  }

  const totalUsers = await User.countDocuments(filter);

  const users = await User.find(filter)
    .select("-password -refreshToken -otp -otpExpireAt")
    .populate("createdBy", "fullName role")
    .sort({
      createdAt: sort === "asc" ? 1 : -1,
    })
    .skip((page - 1) * limit)
    .limit(limit);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        users,
        pagination: {
          totalUsers,
          currentPage: page,
          totalPages: Math.ceil(totalUsers / limit),
          limit,
        },
      },
      "Users fetched successfully",
    ),
  );
});

//get User By Id
const getUserById = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  if (!userId) {
    throw new ApiError(400, "User ID is required");
  }

  const user = await User.findOne({
    _id: userId,
    isDeleted: false,
  }).select("-password -refreshToken -otp -otpExpireAt");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "User fetched successfully"));
});

// Update User
const updateUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  const {
    fullName,
    email,
    phone,
    profileImage,
    role,
    status,
    permissions,
    target,
  } = req.body;

  const user = await User.findOne({
    _id: userId,
    isDeleted: false,
  });

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (role && req.user._id.toString() === user._id.toString()) {
    throw new ApiError(403, "You cannot change your own role");
  }

  // Role Based Security

  if (req.user.role === "ADMIN") {
    if (user.role === "SUPER_ADMIN") {
      throw new ApiError(403, "You cannot update Super Admin");
    }

    if (role === "SUPER_ADMIN") {
      throw new ApiError(403, "Admin cannot assign Super Admin role");
    }
  }

  if (req.user.role === "TELECALLER") {
    throw new ApiError(403, "You are not authorized to update users");
  }

  // -------------------------
  // Duplicate Email
  // -------------------------

  if (email && email !== user.email) {
    const emailExists = await User.findOne({
      email: email.toLowerCase(),
      _id: { $ne: userId },
    });

    if (emailExists) {
      throw new ApiError(409, "Email already exists");
    }

    user.email = email.toLowerCase();
  }

  // -------------------------
  // Duplicate Phone
  // -------------------------

  if (phone && phone !== user.phone) {
    const phoneExists = await User.findOne({
      phone,
      _id: { $ne: userId },
    });

    if (phoneExists) {
      throw new ApiError(409, "Phone number already exists");
    }

    user.phone = phone;
  }

  // -------------------------
  // Update Fields
  // -------------------------

  if (fullName) user.fullName = fullName;

  if (profileImage !== undefined) {
    user.profileImage = profileImage;
  }

  if (role) {
    user.role = role;
  }

  if (status) {
    user.status = status;
  }

  if (permissions) {
    user.permissions = permissions;
  }

  if (target !== undefined) {
    user.target = target;
  }

  user.updatedBy = req.user._id;

  await user.save();

  const updatedUser = await User.findById(user._id).select(
    "-password -refreshToken -otp -otpExpireAt",
  );

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "User updated successfully"));
});

// Delete User (soft)
const deleteUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  if (!userId) {
    throw new ApiError(400, "User ID is required");
  }

  const user = await User.findOne({
    _id: userId,
    isDeleted: false,
  });

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  // TELECALLER cannot delete users

  if (req.user.role === "TELECALLER") {
    throw new ApiError(403, "You are not authorized to delete users");
  }

  // ADMIN cannot delete SUPER_ADMIN
  if (req.user.role === "ADMIN" && user.role === "SUPER_ADMIN") {
    throw new ApiError(403, "You cannot delete Super Admin");
  }

  // Nobody can delete himself

  if (req.user._id.toString() === user._id.toString()) {
    throw new ApiError(400, "You cannot delete your own account");
  }

  user.isDeleted = true;
  user.deletedAt = new Date();
  user.deletedBy = req.user._id;
  user.updatedBy = req.user._id;

  await user.save({
    validateBeforeSave: false,
  });

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "User deleted successfully"));
});

export { createUser, getAllUsers, getUserById, updateUser, deleteUser };
