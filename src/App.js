import React, { lazy, Suspense, useEffect, useState } from "react";
import * as Sentry from "@sentry/react";
import { CookiesProvider } from "react-cookie";
import Home from "./Pages/Home/Home";
import Articles from "./Pages/Articles/Articles";
import Error from "./Pages/Error/Error";
import { BrowserRouter, Switch, Route, useLocation } from "react-router-dom";
import { DataProvider } from "./GlobalState";
import { GameScoreProvider } from "./Context/GameScoreContext";
import ArticleItem from "./Pages/Articles/Article/Article";
import Login from "./Pages/Auth/login";
import Register from "./Pages/Auth/register";
import ForgotPassword from "./Pages/Auth/forgotPassword";
import ResetPassword from "./Pages/Auth/resetPassword";
import CheckStatus from "./Pages/Auth/checkStatus";
import Pending from "./Pages/Auth/pending";
import Denied from "./Pages/Auth/denied";
import ProLoader from "./Components/Loading/ProLoader";
import { createBrowserHistory } from "history";
import Layout from "./Layout/Layout";
import Loading from "./Loading";
import PrivateRoute from "./PrivateRouter";
import ReactGA from 'react-ga4';

// Loaded when first visited, so readers don't download the editor, admin
// and shop code. Home, the blog and articles stay in the main bundle.
const About = lazy(() => import("./Pages/About/About"));
const Projects = lazy(() => import("./Pages/Projects/Projects"));
const Shop = lazy(() => import("./Pages/Shop/Shop"));
const CreateArticle = lazy(() => import("./Pages/Articles/CreateArticle"));
const LivePreview = lazy(() => import("./Pages/Articles/LivePreview"));
const NewsletterVerify = lazy(() => import("./Pages/Newsletter/Verify"));
const NewsletterUnsubscribe = lazy(() => import("./Pages/Newsletter/Unsubscribe"));
const Saved = lazy(() => import("./Pages/Saved/Saved"));
const ProjectItem = lazy(() => import("./Pages/Projects/Project/Project"));
const CaseStudies = lazy(() => import("./Pages/CaseStudies/CaseStudies"));
const CaseStudyItem = lazy(() => import("./Pages/CaseStudies/CaseStudy/CaseStudy"));
const CaseStudyEntry = lazy(() => import("./Pages/CaseStudies/CaseStudyEntry"));
const Editprofile = lazy(() => import("./Pages/User/editProfile"));
const Profile = lazy(() => import("./Pages/User/profile"));
const Products = lazy(() => import("./Pages/Products/Products"));
const CreateProduct = lazy(() => import("./Components/Product/CreateProduct"));
const DetailProduct = lazy(() => import("./Components/Product/DetailProduct"));
const OrderDetails = lazy(() => import("./Components/Order/OrderDetials"));
const Checkout = lazy(() => import("./Pages/Checkout/Checkout"));
const UsersList = lazy(() => import("./Components/User/ListUser"));
const History = lazy(() => import("./Pages/Order/History"));
const CreateArt = lazy(() => import("./Pages/Shop/CreateArt"));
const Downloads = lazy(() => import("./Pages/Order/Downloads"));
const RedeemStore = lazy(() => import("./Pages/Shop/RedeemStore"));
const UploadList = lazy(() => import("./Components/User/UploadList"));
const AdminOverview = lazy(() => import("./Pages/Admin/AdminOverview"));
const AdminBlogs = lazy(() => import("./Pages/Admin/AdminBlogs"));
const AdminProducts = lazy(() => import("./Pages/Admin/AdminProducts"));
const AdminArt = lazy(() => import("./Pages/Admin/AdminArt"));
const AdminRoadmap = lazy(() => import("./Pages/Admin/Roadmap/AdminRoadmap"));
const Tools = lazy(() => import("./Pages/Tools"));
const Contact = lazy(() => import("./Pages/Contact/Contact"));

const App = () => {
  const history = createBrowserHistory();
  if (process.env.NODE_ENV === 'production' && process.env.REACT_APP_GOOGLE_MEASUREMENT_ID) {
    ReactGA.initialize(process.env.REACT_APP_GOOGLE_MEASUREMENT_ID);
    history.listen((location, action) => {
      ReactGA.send({
        hitType: "pageview",
        page: location.pathname,
        title: location.search,
      });
    });
    useEffect(() => {
      ReactGA.send({
        hitType: "pageview",
        page: window.location.pathname,
        title: window.location.search,
      });
    }, []);

  }

  return (
    <BrowserRouter history={history}>
      <CookiesProvider defaultSetOptions={{ path: '/' }}>
        <DataProvider>
          <GameScoreProvider>
            <Layout>
              <Suspense fallback={<ProLoader />}>
                <Switch>
                <Route exact={true} path="/" render={() => <Home />} />
                  {/* Static */}
                  <Route path="/about" exact={true} component={About} />
                  <Route path="/contact" exact={true} component={Contact} />
                  {/* Static */}
                {/* Blog */}
                <Route path="/blog" exact={true} component={Articles} />
                <Route path="/blog/:id" exact={true} component={ArticleItem} />
                <Route path="/newsletter/verify/:token" exact={true} component={NewsletterVerify} />
                <Route path="/newsletter/unsubscribe/:token" exact={true} component={NewsletterUnsubscribe} />
                <Route path="/saved" exact={true} component={Saved} />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/blog/new"
                  exact={true}
                  element={CreateArticle}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/blog/edit/:id"
                  exact={true}
                  element={CreateArticle}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/blog/preview"
                  exact={true}
                  element={LivePreview}
                />
                {/* Blog */}
                {/* Authentication */}
                <Route path="/login" exact={true} component={Login} />
                <Route path="/register" exact={true} component={Register} />
                <Route path="/forgot-password" exact={true} component={ForgotPassword} />
                <Route path="/reset-password" exact={true} component={ResetPassword} />
                {/* Storm Gate emails links as /reset-password/<token>. */}
                <Route path="/reset-password/:token" exact={true} component={ResetPassword} />
                <Route path="/check-status" exact={true} component={CheckStatus} />
                <Route path="/pending" exact={true} component={Pending} />
                <Route path="/denied" exact={true} component={Denied} />
                {/* Authentication */}
                {/* Showcase */}
                <Route path="/project" exact={true} component={Projects} />
                <Route path="/project/:id" exact={true} component={ProjectItem} />
                <Route path="/case-studies" exact={true} component={CaseStudies} />
                <Route path="/case-studies/:group/:study" exact={true} component={CaseStudyItem} />
                <Route path="/case-studies/:slug" exact={true} component={CaseStudyEntry} />
                {/* Showcase */}
                {/* UserManagement */}
                <PrivateRoute
                  type={"login"}
                  path="/profile"
                  exact={true}
                  element={Profile}
                >
                  <Profile />
                </PrivateRoute>
                {/* <PrivateRoute type={"login"} path="/profile" exact={true} element={Profile} /> */}
                <PrivateRoute
                  type={"login"}
                  path="/profile/edit"
                  exact={true}
                  element={Editprofile}
                />
                {/* UserManagement */}
                {/* AdminManagement */}
                <PrivateRoute
                  type={"admin"}
                  path="/admin"
                  exact={true}
                  element={AdminOverview}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/blogs"
                  exact={true}
                  element={AdminBlogs}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/users"
                  exact={true}
                  element={UsersList}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/uploads"
                  exact={true}
                  element={UploadList}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/products"
                  exact={true}
                  element={AdminProducts}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/art"
                  exact={true}
                  element={AdminArt}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/roadmap"
                  exact={true}
                  element={AdminRoadmap}
                />
                {/* AdminManagement */}
                {/* Shop */}
                <PrivateRoute
                  type={"login"}
                  path="/shop"
                  exact={true}
                  element={Shop}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/products"
                  exact={true}
                  element={Products}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/products/detail/:id"
                  exact={true}
                  element={DetailProduct}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/shop/create_product"
                  exact={true}
                  element={CreateProduct}
                />
                <PrivateRoute
                  type={"admin"}
                  path="/admin/shop/edit_product/:id"
                  exact={true}
                  element={CreateProduct}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/products/history"
                  exact={true}
                  element={History}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/create-art"
                  exact={true}
                  element={CreateArt}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/my-art"
                  exact={true}
                  element={Downloads}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/products/history/:id"
                  exact={true}
                  element={OrderDetails}
                />
                <PrivateRoute
                  type={"login"}
                  path="/shop/cart"
                  exact={true}
                  element={Checkout}
                />
                <Route
                  path="/shop/redeem"
                  exact={true}
                  render={() => <RedeemStore />}
                />
                {/* Shop */}
                {/* Tools */}
                <Route path="/tools" exact render={() => (<Tools />)} />
                {/* Game center relocated to asperiagames.com. Redirect old
                    /gamecorner* links (non-exact match covers subpaths). */}
                <Route
                  path="/gamecorner"
                  render={() => {
                    window.location.replace("https://asperiagames.com");
                    return null;
                  }}
                />
                  {/* 404 — catch-all, must remain last */}
                  <Route component={Error} />
                </Switch>
              </Suspense>
            </Layout>
          </GameScoreProvider>
        </DataProvider>
      </CookiesProvider>
    </BrowserRouter>
  );
};

export default Sentry.withProfiler(App);
