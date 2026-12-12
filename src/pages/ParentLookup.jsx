import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PublicHeader, StatusBadge } from '../components/Layout'
import AthleteAvatar from '../components/AthleteAvatar'
import { db } from '../lib/demoStore'

// IKA-PARENT-RELATIVE-START-V1-20261212
// Widok publiczny: liczba minut do startu bez sekund. Bez dodatkowych zapytan do Supabase.
const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const plannedHour = (entry) => {
  const value = String(entry.estimatedStart || '').trim()
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value)
  return match && Number(match[1]) < 24 && Number(match[2]) < 60
    ? `${match[1].padStart(2, '0')}:${match[2]}` : ''
}

const relativeMinutes = (raw) => {
  const minutes = Math.max(0, Math.ceil(Number(raw)))
  if (minutes <= 1) return 'za chwilę'
  if (minutes >= 1440) {
    const days = Math.floor(minutes / 1440)
    const suffix = days === 1 ? 'dzień' : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? 'dni' : 'dni'
    const hours = Math.floor((minutes % 1440) / 60)
    return `za ${days} ${suffix}${hours ? ` ${hours} godz.` : ''}`
  }
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return `za ${hours} godz.${mins ? ` ${mins} min` : ''}`
  }
  return `za ${minutes} min`
}

const startPresentation = (entry, tournament, now = new Date()) => {
  if (entry.liveStatus === 'done') return { main: 'Zakończono', detail: '' }
  if (entry.liveStatus === 'active') return { main: 'TRWA TERAZ', detail: 'Start w toku' }

  const planned = plannedHour(entry)
  const date = String(tournament?.date || '').slice(0, 10)
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
  const today = localDateKey(now)
  const fights = Number.isInteger(entry.fightsRemaining) && entry.fightsRemaining >= 0
    ? entry.fightsRemaining : null
  const fightsInfo = fights === null ? '' : fights === 0 ? 'następny start w kolejce'
    : `${fights} ${fights === 1 ? 'walka' : fights % 10 >= 2 && fights % 10 <= 4 && (fights % 100 < 12 || fights % 100 > 14) ? 'walki' : 'walk'} przed startem`

  if (validDate && date < today) return { main: 'Termin minął', detail: planned ? `Plan: ${planned}` : '' }
  if (validDate && date > today) {
    if (!planned) return { main: 'Czas nieustalony', detail: 'Harmonogram w przygotowaniu' }
    const [hours, minutes] = planned.split(':').map(Number)
    const [year, month, day] = date.split('-').map(Number)
    const start = new Date(year, month - 1, day, hours, minutes).getTime()
    return { main: relativeMinutes((start - now.getTime()) / 60000), detail: `Plan: ${planned}` }
  }

  const eta = entry.etaMinutes
  const plannedStamp = validDate && planned
    ? new Date(...date.split('-').map((v, index) => Number(v) - (index === 1 ? 1 : 0)), ...planned.split(':').map(Number)).getTime()
    : NaN
  const plannedPassed = Number.isFinite(plannedStamp) && plannedStamp < now.getTime() - 60000
  if (Number.isFinite(eta) && eta > 0) {
    return { main: relativeMinutes(eta), detail: fightsInfo || (planned ? `Plan: ${planned}` : 'Czas orientacyjny') }
  }
  if (fights === 0) return { main: 'Następny start', detail: plannedPassed ? 'Planowana godzina minęła' : 'Oczekiwanie na wywołanie' }
  if (plannedPassed) return { main: 'Start opóźniony', detail: fightsInfo || `Plan: ${planned}` }
  if (Number.isFinite(eta) && eta === 0) return { main: 'za chwilę', detail: fightsInfo || 'Czas orientacyjny' }
  return { main: 'Czas nieustalony', detail: fightsInfo || (planned ? `Plan: ${planned}` : 'Harmonogram w przygotowaniu') }
}

function RelativeStart({ entry, tournament }) {
  const result = startPresentation(entry, tournament)
  return <>
    <small>Do startu</small>
    <strong style={{ fontSize: 'clamp(16px, 1.35vw, 23px)', lineHeight: 1.16, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{result.main}</strong>
    {result.detail && <b className="eta-minutes">{result.detail}</b>}
  </>
}

export default function ParentLookup() {
  const [searchParams] = useSearchParams()
  const directAthleteId = searchParams.get('athlete') || ''
  const [name, setName] = useState('')
  const [activeName, setActiveName] = useState('')
  const [results, setResults] = useState([])
  const [searched, setSearched] = useState(false)
  const [selectedMat, setSelectedMat] = useState('')
  const [matRows, setMatRows] = useState([])
  const [lastUpdate, setLastUpdate] = useState(new Date())
  const tournament = db.getTournament()
  const matOptions = useMemo(
    () => Array.from({ length: Math.max(1, Number(tournament.matCount) || 1) }, (_, index) => `Tatami ${index + 1}`),
    [tournament.matCount],
  )

  useEffect(() => {
    if (matOptions.length > 1 && !selectedMat) setSelectedMat(matOptions[0])
    if (selectedMat && !matOptions.includes(selectedMat)) setSelectedMat(matOptions[0] || '')
  }, [matOptions, selectedMat])

  useEffect(() => {
    const refresh = () => {
      if (directAthleteId) {
        setResults(db.parentLookupById(directAthleteId))
        setSearched(true)
      } else if (activeName) setResults(db.parentLookup(activeName))
      if (selectedMat) setMatRows(db.publicTatamiLookup(selectedMat))
      else setMatRows([])
      setLastUpdate(new Date())
    }

    refresh()
    window.addEventListener('storage', refresh)
    window.addEventListener('ika:data', refresh)
    window.addEventListener('ika:live', refresh)
    const interval = setInterval(refresh, 1500)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('ika:data', refresh)
      window.removeEventListener('ika:live', refresh)
      clearInterval(interval)
    }
  }, [activeName, selectedMat, directAthleteId])

  const submit = (e) => {
    e.preventDefault()
    const next = name.trim()
    setActiveName(next)
    setResults(db.parentLookup(next))
    setSearched(true)
    setLastUpdate(new Date())
  }

  return (
    <div>
      <PublicHeader />
      <main className="public-page">
        <section className="lookup-hero">
          <span className="eyebrow">Informacja na żywo</span>
          <h1>Sprawdź start zawodnika</h1>
          <p>{directAthleteId ? 'Kod QR otworzył bezpośredni podgląd zawodnika. Poniżej zobaczysz wszystkie jego konkurencje, tatami i aktualne szacunki startu.' : 'Wpisz imię, nazwisko albo ich fragment. System pokaże tatami i orientacyjny czas do rozpoczęcia startu.'}</p>
          {!directAthleteId && <form className="lookup-form" onSubmit={submit}>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Imię lub nazwisko zawodnika" />
            <button className="btn btn-primary">Sprawdź na żywo</button>
          </form>}
          <small className="privacy-note">Widok aktualizuje się automatycznie wraz z przebiegiem zawodów. Podany czas jest szacunkowy i może zmienić się w trakcie turnieju.</small>
        </section>

        {!directAthleteId && matOptions.length > 1 && (
          <section className="tatami-public-picker">
            <div>
              <span className="eyebrow">Kilka tatami</span>
              <h2>Sprawdź najbliższe starty na wybranym tatami</h2>
              <p>Wybierz tatami, aby zobaczyć zawodników oczekujących na start i orientacyjny czas pozostały do rozpoczęcia.</p>
            </div>
            <label>
              Tatami
              <select value={selectedMat} onChange={(e) => setSelectedMat(e.target.value)}>
                {matOptions.map((mat) => <option value={mat} key={mat}>{mat}</option>)}
              </select>
            </label>
          </section>
        )}

        {!directAthleteId && selectedMat && matOptions.length > 1 && (
          <section className="tatami-public-list">
            <div className="tatami-public-title">
              <div><span className="eyebrow">LIVE</span><h2>{selectedMat}</h2></div>
              <small>Aktualizacja {lastUpdate.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</small>
            </div>
            {!matRows.length ? (
              <div className="empty-state"><div className="empty-icon">-</div><h3>Brak zaplanowanych startów</h3><p>Na tym tatami nie ma obecnie zawodników oczekujących na start.</p></div>
            ) : (
              <div className="tatami-public-rows">
                {matRows.map(({ athlete, entry }) => (
                  <article className={`tatami-public-row parent-entry-${entry.liveStatus}`} key={entry.id}>
                    <AthleteAvatar athlete={athlete} />
                    <div className="tatami-public-athlete">
                      <strong>{athlete.name}</strong>
                      <span>{entry.competitionName} • {entry.category || 'Kategoria w przygotowaniu'}</span>
                    </div>
                    <div className="tatami-public-time">
                      <RelativeStart entry={entry} tournament={tournament} />
                    </div>
                    <StatusBadge status={entry.liveStatus} label={entry.liveLabel} />
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="lookup-results">
          {searched && !results.length && <div className="empty-state"><div className="empty-icon">?</div><h3>Nie znaleziono zawodnika</h3><p>Sprawdź pisownię imienia lub nazwiska albo poproś klub o potwierdzenie zgłoszenia.</p></div>}
          {results.map(({ athlete, entries }) => (
            <article className="parent-athlete-card" key={athlete.id}>
              <div className="parent-athlete-head">
                <AthleteAvatar athlete={athlete} large />
                <div><span className="eyebrow">{tournament.name}</span><h2>{athlete.name}</h2><p>{athlete.club || 'Klub niepodany'}</p></div>
                <div className="live-refresh"><span className="live-dot active" />LIVE<small>{lastUpdate.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</small></div>
              </div>
              {!entries.length ? <div className="alert alert-info">Zawodnik jest w systemie, ale nie ma jeszcze przypisanych konkurencji.</div> : (
                <div className="parent-entry-list">
                  {entries.map((entry) => (
                    <div className={`parent-entry parent-entry-${entry.liveStatus}`} key={entry.id}>
                      <div className="parent-main-info">
                        <strong>{entry.competitionName}</strong>
                        <span>{entry.category || 'Kategoria w przygotowaniu'} • {entry.mat || 'Tatami w przygotowaniu'}</span>
                        <small>Na tatami teraz: <b>{entry.currentOnMat}</b></small><a className="ika-live-entry-link" href={`/wyniki-live?athlete=${encodeURIComponent(athlete.id)}${entry.categoryId ? `&category=${encodeURIComponent(`id:${entry.categoryId}`)}` : ""}`}>Zobacz wyniki i drabinkę</a>
                      </div>
                      <div className="fights-counter">
                        <small>Do startu</small>
                        {entry.liveStatus === 'done' ? <strong>-</strong> : entry.liveStatus === 'active' ? <strong>TERAZ</strong> : Number.isInteger(entry.fightsRemaining) ? <strong>{entry.fightsRemaining}</strong> : <strong>-</strong>}
                        <span>{entry.liveStatus === 'active' ? 'walka trwa' : entry.liveStatus === 'done' ? 'zakończono' : entry.fightsRemaining === 1 ? 'walka' : 'walk'}</span>
                      </div>
                      <div className="parent-time">
                        <RelativeStart entry={entry} tournament={tournament} />
                      </div>
                      <StatusBadge status={entry.liveStatus} label={entry.liveLabel} />
                    </div>
                  ))}
                </div>
              )}
              <div className="time-warning">Szacunek jest liczony z aktualnej kolejki walk, pozostałego czasu aktywnej walki i czasu pojedynku ustawionego dla kategorii. Przerwy sędziowskie i zmiany organizacyjne mogą go przesunąć.</div>
            </article>
          ))}
        </section>
      </main>
    </div>
  )
}
