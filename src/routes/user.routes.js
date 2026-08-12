import { Router } from "express";

import {
  createUser,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
} from "../controlers/user.controller.js";

import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();
router.route("/")
.post(verifyJWT, createUser)
.get(verifyJWT, getAllUsers);

router
  .route("/:userId")
  .get(verifyJWT, getUserById)
  .patch(verifyJWT, updateUser)
  .delete(verifyJWT, deleteUser);

export default router;
