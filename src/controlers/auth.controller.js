import User from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import jwt from "jsonwebtoken";
import sendEmail from "../utils/sendEmail.js";
import bcrypt from "bcrypt";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
};

// Generate Access Token & Refresh Token
 
const generateAccessAndRefreshToken = async (userId) => {
  try {
    const user = await User.findById(userId).select("+refreshToken");

    const accessToken = user.generateAccessToken();
    const refreshToken = user.generateRefreshToken();

    user.refreshToken = refreshToken;

    await user.save({
      validateBeforeSave: false,
    });

    return {
      accessToken,
      refreshToken,
    };
  } catch (error) {
    throw new ApiError(500, "Failed to generate tokens");
  }
};

// Login User
 
const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new ApiError(400, "Email and Password are required");
  }

  const user = await User.findOne({
    email: email.toLowerCase(),
    isDeleted: false,
  }).select("+password +refreshToken");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (user.status !== "ACTIVE") {
    throw new ApiError(
      403,
      "Your account is inactive. Please contact administrator.",
    );
  }

  const isPasswordCorrect = await user.comparePassword(password);

  if (!isPasswordCorrect) {
    throw new ApiError(401, "Invalid email or password");
  }

  const { accessToken, refreshToken } = await generateAccessAndRefreshToken(
    user._id,
  );

  user.lastLogin = new Date();

  await user.save({
    validateBeforeSave: false,
  });

  const loggedInUser = await User.findById(user._id).select(
    "-password -refreshToken -otp -otpExpireAt",
  );

  return res
    .status(200)
    .cookie("accessToken", accessToken, {
      ...cookieOptions,
      maxAge: 15 * 60 * 1000,
    })
    .cookie("refreshToken", refreshToken, {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    })
    .json(
      new ApiResponse(
        200,
        {
          user: loggedInUser,
          accessToken,
          refreshToken,
        },
        "Login successful",
      ),
    );
});

//getCurrent user
const getCurrentUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select(
    "-password -refreshToken -otp -otpExpireAt",
  );

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Current user fetched successfully"));
});
// Logout User
const logoutUser = asyncHandler(async (req, res) => {
  await User.findByIdAndUpdate(
    req.user._id,
    {
      $unset: {
        refreshToken: 1,
      },
    },
    {
      new: true,
    },
  );

  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, {}, "Logout successful"));
});

// Refresh Access Token

const refreshAccessToken = asyncHandler(async (req, res) => {
  // Get Refresh Token
  const incomingRefreshToken =
    req.cookies?.refreshToken || req.body?.refreshToken;

  if (!incomingRefreshToken) {
    throw new ApiError(401, "Unauthorized request");
  }

  try {
    // Verify Refresh Token
    const decodedToken = jwt.verify(
      incomingRefreshToken,
      process.env.REFRESH_TOKEN_SECRET,
    );

    // Find User
    const user = await User.findById(decodedToken?._id).select("+refreshToken");

    if (!user) {
      throw new ApiError(401, "Invalid refresh token");
    }

    // Check Token Match
    if (user.refreshToken !== incomingRefreshToken) {
      throw new ApiError(401, "Refresh token is expired or already used");
    }

    // Generate New Tokens
    const { accessToken, refreshToken } = await generateAccessAndRefreshToken(
      user._id,
    );

    return res
      .status(200)
      .cookie("accessToken", accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      })
      .cookie("refreshToken", refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      })
      .json(
        new ApiResponse(
          200,
          {
            accessToken,
            refreshToken,
          },
          "Access token refreshed successfully",
        ),
      );
  } catch (error) {
    throw new ApiError(401, "Invalid or expired refresh token");
  }
});

// Forgot Password
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new ApiError(400, "Email is required");
  }

  const user = await User.findOne({
    email: email.toLowerCase(),
    isDeleted: false,
  });
  
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (user.status !== "ACTIVE") {
    throw new ApiError(
      403,
      "Your account is inactive. Please contact administrator.",
    );
  }

  // Generate 6 digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  // OTP expires in 10 minutes
  const otpExpireAt = new Date(Date.now() + 10 * 60 * 1000);

  user.otp = otp;
  user.otpExpireAt = otpExpireAt;

  await user.save({
    validateBeforeSave: false,
  });

  await sendEmail({
    to: user.email,
    subject: "Password Reset OTP",
    html: `
      <h2>Vendor Management System</h2>

      <p>Hello ${user.fullName},</p>

      <p>Your OTP is</p>

      <h1>${otp}</h1>

      <p>This OTP will expire in 10 minutes.</p>
  `,
  });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        email: user.email,
        otpExpireAt,
      },
      "OTP sent successfully",
    ),
  );
});

// Verify OTP
  
const verifyOtp = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    throw new ApiError(400, "Email and OTP are required");
  }

  const user = await User.findOne({
    email: email.toLowerCase(),
    isDeleted: false,
  }).select("+otp +otpExpireAt");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (!user.otp) {
    throw new ApiError(400, "No OTP found. Please request a new OTP.");
  }

  if (user.otp !== otp) {
    throw new ApiError(400, "Invalid OTP");
  }

  if (user.otpExpireAt < new Date()) {
    throw new ApiError(400, "OTP has expired. Please request a new OTP.");
  }

  // Clear OTP after successful verification
  user.isOtpVerified = true;
  user.otp = null;
  user.otpExpireAt = null;

  await user.save({
    validateBeforeSave: false,
  });

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "OTP verified successfully"));
});

// Resend OTP

const resendOtp = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new ApiError(400, "Email is required");
  }

  const user = await User.findOne({
    email: email.toLowerCase(),
    isDeleted: false,
  }).select("+otp +otpExpireAt");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (user.status !== "ACTIVE") {
    throw new ApiError(
      403,
      "Your account is inactive. Please contact administrator.",
    );
  }

  // Generate New OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  // OTP expires in 10 minutes
  const otpExpireAt = new Date(Date.now() + 10 * 60 * 1000);

  user.otp = otp;
  user.otpExpireAt = otpExpireAt;
  user.isOtpVerified = false;

  await user.save({
    validateBeforeSave: false,
  });

  // Send OTP Email
  await sendEmail({
    to: user.email,
    subject: "Password Reset OTP",
    html: `
      <div style="font-family: Arial, sans-serif;">
        <h2>Vendor Management System</h2>

        <p>Hello ${user.fullName},</p>

        <p>Your new OTP is:</p>

        <h1 style="letter-spacing:5px;">${otp}</h1>

        <p>This OTP will expire in <strong>10 minutes</strong>.</p>

        <p>If you didn't request this, please ignore this email.</p>

        <br/>

        <p>Regards,</p>
        <strong>Vendor Management Team</strong>
      </div>
    `,
  });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        email: user.email,
        otpExpireAt,
      },
      "OTP resent successfully",
    ),
  );
});

// Reset Password
const resetPassword = asyncHandler(async (req, res) => {
  const { email, newPassword, confirmPassword } = req.body;

  if (!email || !newPassword || !confirmPassword) {
    throw new ApiError(400, "All fields are required");
  }

  if (newPassword !== confirmPassword) {
    throw new ApiError(400, "Passwords do not match");
  }

  if (newPassword.length < 6) {
    throw new ApiError(400, "Password must be at least 6 characters long");
  }

  const user = await User.findOne({
    email: email.toLowerCase(),
    isDeleted: false,
  }).select("+password +refreshToken");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (!user.isOtpVerified) {
    throw new ApiError(403, "Please verify OTP before resetting your password");
  }

  // Update Password
  user.password = newPassword;

  // Reset OTP Related Fields
  user.isOtpVerified = false;
  user.otp = null;
  user.otpExpireAt = null;

  // Invalidate Refresh Token
  user.refreshToken = null;

  // Update Password Changed Time
  user.passwordChangedAt = new Date();

  await user.save();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        {},
        "Password reset successfully. Please login again.",
      ),
    );
});



export {
  loginUser,
  logoutUser,
  refreshAccessToken,
  forgotPassword,
  verifyOtp,
  resendOtp,
  resetPassword,
  getCurrentUser,
};
