import { useState, useEffect, useCallback } from 'react';

function KanyeWestAPI() {
    // Fetched once a page asks for it (useLoaded in GlobalState).
    const [wanted, setWanted] = useState(false)
    const load = useCallback(() => setWanted(true), [])
    const [callback, setCallback] = useState(false)
    const [kayneWestData, setKayneWestData] = useState([])

    const fetchData = () => {
        return fetch(`https://api.kanye.rest/`)
          .then((response) => response.json())
          .then((data) => {
            setKayneWestData(data.quote)
          })};
      

    useEffect(() => {
        if (!wanted) return
        fetchData()
    }, [wanted, callback])

    return {
        kayneWestData: [kayneWestData, setKayneWestData],
        fetchData: [fetchData],
        callback: [callback, setCallback],
        load,
    }

}

export default KanyeWestAPI;