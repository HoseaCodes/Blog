import { useState, useEffect, useCallback } from 'react';
import axios from 'axios'

function ProductsAPI() {
    // Fetched once a page asks for it (useLoaded in GlobalState).
    const [wanted, setWanted] = useState(false)
    const load = useCallback(() => setWanted(true), [])
    const [products, setProducts] = useState([])
    const [callback, setCallback] = useState(false)
    const [category, setCategory] = useState('')
    const [sort, setSort] = useState('')
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [result, setResult] = useState(0)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)

    useEffect(() => {
        if (!wanted) return
        const getProducts = async () => {
            setLoading(true)
            setError(null)
            try {
                const res = await axios.get(`/api/products?limit=${page * 9}&${sort}&title[regex]=${search}`)
                setProducts(res.data.products)
                setResult(res.data.result)
            } catch (err) {
                console.error('Failed to load products:', err.message)
                setProducts([])
                setResult(0)
                setError(err.message || 'Failed to load products')
            } finally {
                setLoading(false)
            }
        }
        getProducts()
    }, [wanted, callback, category, sort, search, page])

    return {
        products: [products, setProducts],
        callback: [callback, setCallback],
        category: [category, setCategory],
        sort: [sort, setSort],
        search: [search, setSearch],
        page: [page, setPage],
        result: [result, setResult],
        loading: [loading, setLoading],
        error: [error, setError],
        load,
    }


}

export default ProductsAPI;
