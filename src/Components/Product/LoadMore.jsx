import React, { useContext, useState } from 'react';

import Loading from '../Loading/Loading'
import { GlobalState, useLoaded } from '../../GlobalState';
import './Products.css';

// Load additional Products for pagination
const LoadMore = () => {

    const state = useContext(GlobalState)
    useLoaded("productsAPI")
    const [page, setPage] = state.productsAPI.page
    const [result] = state.productsAPI.result
    const [loading] = useState(false)

    if (loading) return <div className="products"><Loading /></div>

    return (
        <>
            <div className="load_more">
                {
                    result < page * 9 ? ""
                        : <button onClick={() => setPage(page + 1)}>Load More</button>
                }
            </div>
        </>
    )
}

export default LoadMore;
