const express = require('express')
const { getDB } = require('../lib/db')
const { validateAddress, createAddress, updateAddress, deleteAddress } = require('../lib/mx-address')
const router = express.Router()
function error(res, result) { return res.status(result.code === 'ERR_NOT_FOUND' ? 404 : 422).json({ code: result.code === 'ERR_NOT_FOUND' ? 404 : 422, msg: result.msg, data: null }) }
router.get('/list', (req, res) => {
  const rows = getDB().prepare('SELECT * FROM member_address WHERE member_id = ? ORDER BY is_default DESC, id DESC').all(req.user.id)
  res.json({ code: 200, msg: 'success', data: rows })
})
router.get('/detail/:id', (req, res) => {
  const row = getDB().prepare('SELECT * FROM member_address WHERE id = ? AND member_id = ?').get(req.params.id, req.user.id)
  if (!row) return res.status(404).json({ code: 404, msg: 'ERR_NOT_FOUND: Dirección no encontrada', data: null })
  res.json({ code: 200, msg: 'success', data: row })
})
router.post('/create', (req, res) => {
  const result = createAddress(getDB(), req.user.id, req.body)
  if (!result.ok) return error(res, result)
  res.json({ code: 200, msg: 'Dirección creada', data: { id: result.id } })
})
router.put('/update/:id', (req, res) => {
  const result = updateAddress(getDB(), req.user.id, req.params.id, req.body)
  if (!result.ok) return error(res, result)
  res.json({ code: 200, msg: 'Dirección actualizada', data: null })
})
router.delete('/delete/:id', (req, res) => {
  const result = deleteAddress(getDB(), req.user.id, req.params.id)
  if (!result.ok) return error(res, result)
  res.json({ code: 200, msg: 'Dirección eliminada', data: null })
})
module.exports = router
