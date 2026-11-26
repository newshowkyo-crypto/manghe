const express = require('express');
const retired = require('../lib/feature-retired').featureRetired;

const router = express.Router();
router.post('/verify', retired);

module.exports = router;
