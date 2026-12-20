import express from 'express';
import {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject
} from '../controllers/project.js';
import auth from '../utils/auth.js';
import authAdmin from '../utils/authAdmin.js';

const router = express.Router();

// Reads are public — the /project grid and /project/:id detail page are part
// of the public site. Writes are admin only, matching routes/articles.js.
router
  .route("/projects")
  .get(getProjects)
  .post(auth, authAdmin, createProject);

router
  .route("/projects/:id")
  .get(getProjectById)
  .put(auth, authAdmin, updateProject)
  .delete(auth, authAdmin, deleteProject);

export default router;
