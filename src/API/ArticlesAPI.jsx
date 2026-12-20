import { useState, useEffect, useCallback } from 'react';
import axios from 'axios'

function ArticlesAPI() {
    // Fetched once a page asks for it (useLoaded in GlobalState).
    const [wanted, setWanted] = useState(false)
    const load = useCallback(() => setWanted(true), [])
    const [articles, setArticles] = useState([])
    const [result, setResult] = useState(0)
    const [callback, setCallback] = useState(false)
    const [category, setCategory] = useState('')
    const [loaded, setLoaded] = useState(false)

    useEffect(() => {
        if (!wanted) return
        const getArticles = async () => {
            const res = await axios.get(`/api/articles`);
            setArticles(res.data.articles)
            setResult(res.data.result)
            setLoaded(true)
        }
        getArticles()
    }, [wanted, callback, category])

    return {
        articles: [articles, setArticles],
        result: [result, setResult],
        callback: [callback, setCallback],
        category: [category, setCategory],
        loaded: [loaded],
        load,
    }

}

export default ArticlesAPI;
