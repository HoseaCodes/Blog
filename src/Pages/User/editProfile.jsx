import React, { useContext, useEffect, useState } from 'react';
import { GlobalState } from '../../GlobalState';
import { useHistory } from 'react-router-dom';
import axios from 'axios';

const TEXT_FIELDS = [
    { name: 'name', label: 'Name', required: true },
    { name: 'title', label: 'Title' },
    { name: 'phone', label: 'Phone number' },
    { name: 'location', label: 'Location' },
];
const LIST_FIELDS = [
    { name: 'skills', label: 'Skills' },
    { name: 'websites', label: 'Websites' },
    { name: 'socialMedia', label: 'Social media' },
    { name: 'work', label: 'Work' },
    { name: 'education', label: 'Education' },
];

const asText = (v) => (Array.isArray(v) ? v.join(', ') : v || '');

// Form state is plain text; lists are comma-separated and split on save.
const toForm = (src = {}) => {
    const form = { aboutMe: src.aboutMe || '' };
    for (const f of TEXT_FIELDS) form[f.name] = src[f.name] || '';
    for (const f of LIST_FIELDS) form[f.name] = asText(src[f.name]);
    return form;
};

function Editprofile() {
    const state = useContext(GlobalState)
    const [user] = state.userAPI.user
    const [token] = state.token
    const history = useHistory()
    const [form, setForm] = useState(() => toForm(user))
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    // The saved profile lives in the blog's own database.
    useEffect(() => {
        if (!token) return
        let cancelled = false
        axios.get('/api/user/me', { headers: { Authorization: token } })
            .then(res => { if (!cancelled) setForm(toForm(res.data.profile)) })
            .catch(err => {
                if (cancelled) return
                if (err.response?.status === 404) setError('There is no profile for this account yet.')
                else setError('Could not load your profile.')
            })
            .finally(() => { if (!cancelled) setLoading(false) })
        return () => { cancelled = true }
    }, [token])

    const handleChange = e => {
        const { name, value } = e.target
        setForm(prev => ({ ...prev, [name]: value }))
    }

    const handleSubmit = async e => {
        e.preventDefault()
        setError('')
        setSaving(true)
        try {
            const body = { aboutMe: form.aboutMe }
            for (const f of TEXT_FIELDS) body[f.name] = form[f.name]
            for (const f of LIST_FIELDS) body[f.name] = form[f.name].split(',').map(s => s.trim()).filter(Boolean)
            await axios.put('/api/user/me', body, { headers: { Authorization: token } })
            history.push('/profile')
        } catch (err) {
            setError(err.response?.data?.msg || 'Could not save your profile.')
            setSaving(false)
        }
    }

    return (
        <div className="create_article">
            <div className="container fluid col-md-12">
                <div className="panel panel-default">
                    <div className="panel-heading">
                        <div className="panel-title text-center">Edit Profile</div>
                    </div>
                    <div className="panel-body">
                        {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
                        <form onSubmit={handleSubmit} className="row g-3" aria-busy={loading}>
                            {TEXT_FIELDS.map(f => (
                                <div className="col-md-6" key={f.name}>
                                    <div className="form-group">
                                        <label htmlFor={`p_${f.name}`} className="control-label">
                                            {f.label}{f.required && <span className="asteriskField">*</span>}
                                        </label>
                                        <input id={`p_${f.name}`} className="input-md form-control mb" type="text"
                                            name={f.name} value={form[f.name]} onChange={handleChange}
                                            required={!!f.required} disabled={loading} />
                                    </div>
                                </div>
                            ))}
                            <div className="col-md-6">
                                <div className="form-group">
                                    <label htmlFor="p_email" className="control-label">Email</label>
                                    <input id="p_email" className="input-md form-control mb" type="email"
                                        value={user.email || ''} readOnly disabled />
                                    <small>Your sign-in email can't be changed here.</small>
                                </div>
                            </div>
                            <div className="col-md-12">
                                <div className="form-group">
                                    <label htmlFor="p_aboutMe" className="control-label">About me</label>
                                    <textarea id="p_aboutMe" className="mb" name="aboutMe" rows="4"
                                        style={{ width: '100%' }} value={form.aboutMe}
                                        onChange={handleChange} disabled={loading} />
                                </div>
                            </div>
                            {LIST_FIELDS.map(f => (
                                <div className="col-md-6" key={f.name}>
                                    <div className="form-group">
                                        <label htmlFor={`p_${f.name}`} className="control-label">
                                            {f.label} <small>(separate with commas)</small>
                                        </label>
                                        <textarea id={`p_${f.name}`} className="mb" name={f.name} rows="3"
                                            style={{ width: '100%' }} value={form[f.name]}
                                            onChange={handleChange} disabled={loading} />
                                    </div>
                                </div>
                            ))}
                            <div className="col-md-12">
                                <button className="btn btn-primary btn-md" type="submit" disabled={loading || saving}>
                                    {saving ? 'Saving…' : 'Save profile'}
                                </button>{' '}
                                <button className="btn btn-secondary btn-md" type="button"
                                    onClick={() => history.push('/profile')}>Cancel</button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default Editprofile;
