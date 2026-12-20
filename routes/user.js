import express from 'express';
import auth from '../utils/auth.js';
import isAdmin from '../utils/authAdmin.js';
import {
  updateProfile,
  deleteProfile,
  addCart,
  history,
  getAllUsers,
  register,
  setUserStatus,
  ownAccountOrAdmin,
} from '../controllers/user.js';
const router = express.Router();

// Public — mirrors Storm-Gate registration into the blog DB with status PENDING.
router.post('/register', register);

router.patch('/addcart', auth, addCart);

router.get('/history', auth, history);

// Admin only: lists every account.
router.get('/admin/all', auth, isAdmin, getAllUsers);

router.patch('/:id/status', auth, isAdmin, setUserStatus);

// Your own account, or any account for an admin.
router.route('/:id')
    .put(auth, ownAccountOrAdmin, updateProfile)
    .delete(auth, ownAccountOrAdmin, deleteProfile)


export default router;
