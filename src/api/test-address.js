const express = require('express');
const { getDB } = require('./lib/db');
const authMiddleware = require('./middleware/auth');
const memberExt = require('./routes/member-ext');

const app = express();
app.use(express.json());

// 挂载 member-ext
app.use('/api/address', authMiddleware, memberExt);

app.listen(3002, () => {
  console.log('Test server on 3002');
});
