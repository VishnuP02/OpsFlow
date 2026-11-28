const express = require("express");
const {
  getRequests,
  createRequest,
  updateRequestStatus,
  deleteRequest,
} = require("../controllers/requestController");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate);

router.get("/", getRequests);
router.post("/", createRequest);
router.patch("/:id/status", updateRequestStatus);
router.delete("/:id", deleteRequest);

module.exports = router;
