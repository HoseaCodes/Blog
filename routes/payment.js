import express from 'express';
import auth from '../utils/auth.js';
import authAdmin from '../utils/authAdmin.js';
import {
  getPayments,
  createPayment,
} from '../controllers/payment.js';

const router = express.Router();

// The old shop checkout. Its PayPal button is disabled and this endpoint
// never verified the payment with PayPal, so it is closed.
router.route('/payment')
    .post((req, res) => res.status(410).json({ msg: 'This checkout is no longer available.' }))

router.route('/payment/:id')
    .get(auth, authAdmin, getPayments)


export default router;
