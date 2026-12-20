import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useReducer,
  useCallback,
  useMemo
} from "react";
import ArticlesAPI from './API/ArticlesAPI';
import GithubAPI from './API/GithubAPI';
import UserAPI from "./API/UserAPI";
import KayneWestAPI from "./API/KanyeWestAPI";
import BlogAPI from "./API/BlogAPI";
import MediaAPI from "./API/MediaAPI";
import CollaborationAPI from "./API/CollaborationAPI";
import SEOAPI from "./API/SEOAPI";
import AIAPI from "./API/AIAPI";
import CommentsAPI from "./API/CommentsAPI";
import { v4 } from "uuid";
import ProductsAPI from "./API/ProductsAPI";
import ProjectsAPI from "./API/ProjectsAPI";
import RoadmapAPI from "./API/RoadmapAPI";
import Notification from "./Components/Notification/Notification";
import { useCookies } from "react-cookie";

export const GlobalState = createContext();

// Data that only some pages need (articles, products, projects, roadmap,
// GitHub, Kanye) is fetched the first time a page asks for it, not on every
// page load. Call this in the component that reads it.
export function useLoaded(name) {
  const state = useContext(GlobalState);
  const api = state?.[name];
  const load = api?.load;
  useEffect(() => {
    if (load) load();
  }, [load]);
  return api;
}

export const DataProvider = ({ children }) => {
  const [token, setToken] = useState(false);
  const [cookies] = useCookies(["accesstoken"]);

  const [globalState, dispatch] = useReducer((globalState, action) => {
    switch (action.type) {
      case "ADD_NOTIFICATION":
        return [...globalState, { ...action.payload }];
      case "REMOVE_NOTIFICATION":
        return globalState.filter(element => element.id !== action.id);
      default:
        return globalState;
    }
  }, []);

  useEffect(() => {
    setToken(cookies.accesstoken);
  }, [cookies.accesstoken]);

  // Memoized so its identity is stable across DataProvider renders. Unstable
  // refs in dep arrays caused an infinite refetch loop in CollaborationPanel.
  const collaborationAPI = useMemo(() => CollaborationAPI(token), [token]);

  const state = {
    token: [token, setToken],
    productsAPI: ProductsAPI(),
    projectsAPI: ProjectsAPI(),
    roadmapAPI: RoadmapAPI(),
    articlesAPI: ArticlesAPI(),
    commentsAPI: CommentsAPI,
    userAPI: UserAPI(token),
    githubAPI: GithubAPI(),
    kayneWestAPI: KayneWestAPI(),
    // Enterprise Blog APIs
    blogAPI: BlogAPI(token),
    mediaAPI: MediaAPI(token),
    collaborationAPI,
    seoAPI: SEOAPI(token),
    aiAPI: AIAPI(token),
    dispatch
  };
  return (
    <GlobalState.Provider value={state}>
      <div className={"notification-wrapper"}>
        {globalState.map(note => (
          <Notification dispatch={dispatch} key={note.id} {...note} />
        ))}
      </div>
      {children}
    </GlobalState.Provider>
  );
};

export const useNotification = () => {
  const notification = useContext(GlobalState);
  const { dispatch } = notification;

  return useCallback(
    (props) => {
      dispatch({
        type: "ADD_NOTIFICATION",
        payload: {
          id: v4(),
          ...props
        }
      });
    },
    [dispatch]
  );
};
