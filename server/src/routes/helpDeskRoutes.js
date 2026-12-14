const express = require("express");
const { protect, allowRoles } = require("../middleware/authMiddleware");
const { replyToHelpDesk } = require("../controllers/helpDeskController");

const router = express.Router();

router.post("/chat", protect, allowRoles("user", "seller"), replyToHelpDesk);

module.exports = router;
