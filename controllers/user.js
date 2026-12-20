import mongoose from "mongoose";
import Users from "../models/user.js";
import Payments from "../models/payment.js";
import Logger from "../utils/logger.js";
import { cache } from "../utils/cache.js";
const logger = new Logger("users");

const isAdminRole = (role) => role === 1 || role === "admin";
const normEmail = (e) => String(e || "").trim().toLowerCase();

// Profile fields a user may change about themselves. Never role, status,
// email, password, tokens or the LinkedIn connection.
const PROFILE_FIELDS = ["name", "username", "aboutMe", "avatar", "title", "socialMediaHandles", "projects"];

// Route guard for /api/user/:id. Storm-Gate ids differ from local Users ids,
// so "your own account" is matched by the signed-in email.
async function ownAccountOrAdmin(req, res, next) {
  try {
    const target = mongoose.isValidObjectId(req.params.id)
      ? await Users.findById(req.params.id)
      : null;
    if (!target) return res.status(404).json({ msg: "User not found" });
    const mine = !!req.user?.email && normEmail(target.email) === normEmail(req.user.email);
    if (!mine && !isAdminRole(req.user?.role)) {
      return res.status(403).json({ msg: "You can only change your own account" });
    }
    req.targetUser = target;
    return next();
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: "Something went wrong" });
  }
}

// The signed-in reader's own profile in the blog DB, found by email
// (Storm-Gate ids differ from local ids). GET /api/user/me, PUT /api/user/me.
const MY_TEXT_FIELDS = ["name", "title", "phone", "location", "aboutMe"];
const MY_LIST_FIELDS = ["skills", "websites", "work", "education", "socialMedia"];
const MY_FIELDS = [...MY_TEXT_FIELDS, ...MY_LIST_FIELDS];

function myProfileOf(user) {
  const out = { email: user.email, avatar: user.avatar };
  for (const key of MY_FIELDS) out[key] = user[key] ?? (MY_LIST_FIELDS.includes(key) ? [] : "");
  return out;
}

async function findMe(req) {
  const email = normEmail(req.user?.email);
  if (!email) return null;
  // Sign-in (utils/auth.js) creates the row under Storm-Gate's exact email.
  const exact = await Users.findOne({ email: req.user.email });
  if (exact) return exact;
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return Users.findOne({ email: new RegExp(`^${escaped}$`, "i") });
}

async function getMyProfile(req, res) {
  try {
    const me = await findMe(req);
    if (!me) return res.status(404).json({ msg: "No profile yet" });
    return res.json({ profile: myProfileOf(me) });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: "Something went wrong" });
  }
}

async function updateMyProfile(req, res) {
  try {
    const me = await findMe(req);
    if (!me) return res.status(404).json({ msg: "No profile yet" });
    const body = req.body || {};
    for (const key of MY_TEXT_FIELDS) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== "string") return res.status(400).json({ msg: `${key} must be text` });
      const value = body[key].trim().slice(0, key === "aboutMe" ? 2000 : 200);
      if (key === "name" && !value) return res.status(400).json({ msg: "Name is required" });
      me[key] = value;
    }
    for (const key of MY_LIST_FIELDS) {
      if (body[key] === undefined) continue;
      const list = Array.isArray(body[key]) ? body[key] : String(body[key]).split(",");
      me[key] = list.map((v) => String(v).trim().slice(0, 200)).filter(Boolean).slice(0, 50);
    }
    await me.save();
    return res.json({ msg: "Profile saved", profile: myProfileOf(me) });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: "Something went wrong" });
  }
}

async function addCart(req, res) {
  try {
    const user = await Users.findById(req.user.id);
    if (!user) return res.status(400).json({ msg: "User does not exist" });

    console.log(req.body.cart);

    await Users.findByIdAndUpdate(
      { _id: req.user.id },
      {
        cart: req.body.cart,
      }
    );

    res.clearCookie("history-cache");

    return res.json({ msg: "Added to cart" });
  } catch (err) {
    return res.status(500).json({ msg: err.message });
  }
}

async function history(req, res) {
  try {
    const history = await Payments.find({ user_id: req.user.id });

    res.cookie("history-cache", history.length + "history", {
      maxAge: 1000 * 60 * 60, // would expire after an hour
      httpOnly: true, // The cookie only accessible by the web server
    });

    cache.set(history.length + "history", {
      status: "success",
      result: history,
      location: "cache",
    });
    return res.json({
      status: "success",
      result: history,
      location: "main",
    });
  } catch (err) {
    return res.status(500).json({ msg: err.message });
  }
}

async function updateProfile(req, res) {
  try {
    const originalBody = req.body;
    const {
      notifications,
      favoriteArticles,
      savedArticles,
      likedArticles,
      ...rest
    } = originalBody;

    const originalUser = req.targetUser;

    if (notifications) {
      const existingNotificationsArticle = originalUser.notifications.filter(
        (notification) => notification !== req.params.id
      );
      if (existingNotificationsArticle.length == 1) {
        const removeNotificationsArticles = originalUser.notifications.filter(
          (notification) => notification == req.params.id
        );
        console.log(
          "removeNotificationsArticles",
          req.params.id,
          removeNotificationsArticles
        );
        await Users.findOneAndUpdate(
          { _id: req.params.id },
          {
            notifications: removeNotificationsArticles,
          }
        );
      } else {
        const newNotifications =
          originalUser.notifications.concat(notifications);
        const uniqueNotifications = [...new Set(newNotifications)];
        console.log({notifications})
        console.log("uniqueNotifications", req.params.id, uniqueNotifications);
        await Users.findOneAndUpdate(
          { _id: req.params.id },
          {
            notifications: uniqueNotifications,
          }
        );
      }
    }

    if (favoriteArticles) {
      const newFavoriteArticles =
        originalUser.favoriteArticles.concat(favoriteArticles);
      const uniqueFavoriteArticles = [...new Set(newFavoriteArticles)];
      await Users.findOneAndUpdate(
        { _id: req.params.id },
        {
          favoriteArticles: uniqueFavoriteArticles,
        }
      );
    }

    if (savedArticles) {
      const existingSavedArticle = originalUser.savedArticles.filter(
        (article) => article !== req.params.id
      );
      if (existingSavedArticle.length == 1) {
        const removeSavedArticles = originalUser.savedArticles.filter(
          (article) => article == req.params.id
        );
        console.log("removeSavedArticles", req.params.id, removeSavedArticles);
        await Users.findOneAndUpdate(
          { _id: req.params.id },
          {
            savedArticles: removeSavedArticles,
          }
        );
      } else {
        const newSavedArticles =
          originalUser.savedArticles.concat(savedArticles);
        const uniqueSavedArticles = [...new Set(newSavedArticles)];
        console.log("uniqueSavedArticles", req.params.id, uniqueSavedArticles);
        await Users.findOneAndUpdate(
          { _id: req.params.id },
          {
            savedArticles: uniqueSavedArticles,
          }
        );
      }
    }

    if (likedArticles) {
      const newLikedArticles = originalUser.likedArticles.concat(likedArticles);
      const uniqueLikedArticles = [...new Set(newLikedArticles)];
      await Users.findOneAndUpdate(
        { _id: req.params.id },
        {
          likedArticles: uniqueLikedArticles,
        }
      );
    }

    const profile = {};
    for (const key of PROFILE_FIELDS) {
      if (rest[key] !== undefined) profile[key] = rest[key];
    }
    if (Object.keys(profile).length) {
      await Users.findOneAndUpdate({ _id: req.params.id }, profile, { runValidators: true });
    }

    res.clearCookie("users-cache");
    res.clearCookie("user-cache");

    res.json({ msg: "Updated profile" });
  } catch (err) {
    logger.error(err);
    console.log(err.message);
    return res.status(500).json({ msg: err.message });
  }
}

// Admin only (auth + authAdmin in routes/user.js).
async function getAllUsers(req, res) {
  try {
    const users = await Users.find({}, "-password -resetPasswordToken -resetPasswordExpire")
      .sort({ createdAt: -1 });
    return res.json({ users, count: users.length });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Mirrors a Storm-Gate registration into the blog DB so this app's collections
// have a Users row to reference. Idempotent — calling twice with the same email
// returns the existing record rather than erroring.
async function register(req, res) {
  try {
    const { name, email } = req.body || {};
    if (!email) return res.status(400).json({ msg: "Email is required" });

    let user = await Users.findOne({ email });
    if (user) {
      return res.json({
        msg: "User already exists",
        user: { id: user._id, email: user.email, status: user.status },
      });
    }

    user = await Users.create({
      name: name || email,
      email,
      password: "storm-gate-managed",
      status: "PENDING",
    });

    return res.status(201).json({
      msg: "User created",
      user: { id: user._id, email: user.email, status: user.status },
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

async function setUserStatus(req, res) {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    if (!['APPROVED', 'DENIED'].includes(status)) {
      return res.status(400).json({ msg: "status must be 'APPROVED' or 'DENIED'" });
    }

    const user = await Users.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    ).select('_id email name status');

    if (!user) return res.status(404).json({ msg: 'User not found' });

    return res.json({ msg: `User ${status.toLowerCase()}`, user });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

async function deleteProfile(req, res) {
  try {
    logger.info(`Deleted user ${req.params.id} has been deleted`);

    await Users.findByIdAndDelete(req.params.id);

    res.clearCookie("users-cache");
    res.clearCookie("user-cache");

    res.json({ msg: "Deleted user" });
  } catch (err) {
    logger.error(err);

    return res.status(500).json({ msg: err.message });
  }
}

export {
  ownAccountOrAdmin,
  updateProfile,
  deleteProfile,
  addCart,
  history,
  getAllUsers,
  register,
  setUserStatus,
  getMyProfile,
  updateMyProfile,
};
