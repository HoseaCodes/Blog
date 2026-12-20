import { useState, useEffect, useCallback } from 'react';

function GithubAPI() {
    // Fetched once a page asks for it (useLoaded in GlobalState).
    const [wanted, setWanted] = useState(false)
    const load = useCallback(() => setWanted(true), [])
    const [callback, setCallback] = useState(false)
    const [githubData, setGithubData] = useState([])
    const [repoData, setRepoData] = useState([])
    const [searchTerm, setSearchTerm] = useState("hoseacodes")

    const fetchData = () => {
        return fetch(`https://api.github.com/users/${searchTerm}`)
          .then((response) => response.json())
          .then((data) => {
            fetchRepoData(data)
            setGithubData(data)
          })};
      

    const fetchRepoData = (userData) => {
        return fetch(userData.repos_url)
          .then((response) => response.json())
          .then((data) => setRepoData(data));
      }

    useEffect(() => {
        if (!wanted) return
        fetchData()
    }, [wanted, callback, searchTerm])

    return {
        githubData: [githubData, setGithubData],
        repoData: [repoData, setRepoData],
        callback: [callback, setCallback],
        searchTerm: [searchTerm, setSearchTerm],
        load,
    }


}

export default GithubAPI;