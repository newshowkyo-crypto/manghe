// R21 Recovery API startup script - uses recovery run DB and ports
process.env.DB_PATH = 'E:\\逆向\\1\\docs\\evidence\\r15-20261110T135852Z-163407-recovery\\runtime.db';
process.env.PORT = '3651';
process.env.JWT_SECRET = 'c43ebee3e99990167919d573418e51306e4c009a8d58e6195e5a4770ab2a7f36fc40b2d019908eae2c6a50821d7b53b2bda2335440400cf0867a6eb57df5887d';
require('../src/api/index.js');
