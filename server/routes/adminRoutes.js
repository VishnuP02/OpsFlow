const express = require("express");
const {
  listUsers,
  updateUser,
  unlockUser,
  listAudit,
} = require("../controllers/adminController");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate, requireRole("admin"));

router.get("/users", listUsers);
router.patch("/users/:id", updateUser);
router.post("/users/:id/unlock", unlockUser);
router.get("/audit", listAudit);

module.exports = router;
