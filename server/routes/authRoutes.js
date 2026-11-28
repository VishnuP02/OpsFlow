const express = require("express");
const { register, login, me, refresh, logout } = require("../controllers/authController");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", authenticate, me);
router.post("/refresh", authenticate, refresh);
router.post("/logout", authenticate, logout);

module.exports = router;
