"use client";

import { useState, useRef, useCallback } from "react";
import styles from "./page.module.css";

export default function Home() {
  const [file, setFile]         = useState(null);
  const [preview, setPreview]   = useState(null);
  const [items, setItems]       = useState([]);
  const [meta, setMeta]         = useState({ store:"", date:"", total:"" });
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [confidence, setConfidence] = useState(null);
  const fileInputRef = useRef(null);

  /* ── file handling ── */
  const handleFile = useCallback((f) => {
    if (!f) return;
    const ok = ["image/jpeg","image/jpg","image/png","image/webp","application/pdf"];
    if (!ok.includes(f.type))  { setError("Please upload a JPG, PNG, WEBP, or PDF."); return; }
    if (f.size > 20*1024*1024) { setError("File must be under 20 MB."); return; }
    setError(null); setFile(f); setItems([]); setMeta({store:"",date:"",total:""}); setDownloaded(false); setConfidence(null);
    if (f.type !== "application/pdf") {
      const r = new FileReader();
      r.onload = e => setPreview(e.target.result);
      r.readAsDataURL(f);
    } else { setPreview("pdf"); }
  }, []);

  const handleDrop = useCallback(e => {
    e.preventDefault(); setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  }, [handleFile]);

  /* ── extract ── */
  const handleExtract = async () => {
    if (!file) return;
    setLoading(true); setError(null); setItems([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res  = await fetch("/api/extract", { method:"POST", body:fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Extraction failed");
      setItems(data.items.map((it,i) => ({ ...it, id:i })));
      setMeta(data.meta || { store:"", date:"", total:"" });
      if (data.confidence != null) setConfidence(Math.round(data.confidence * 100));
    } catch(err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const updateItem = (id, field, val) =>
    setItems(prev => prev.map(it => it.id===id ? {...it,[field]:val} : it));
  const addRow    = () => setItems(prev => [...prev, {id:Date.now(), description:"",quantity:"1",unit_price:"",total:""}]);
  const deleteRow = id  => setItems(prev => prev.filter(it => it.id!==id));

  /* ── csv export ── */
  const downloadCSV = () => {
    const rows = [
      ["#","Description","Quantity","Unit Price","Total"],
      ...items.map((it,i) => [i+1, `"${(it.description||"").replace(/"/g,'""')}"`, it.quantity||"", it.unit_price||"", it.total||""]),
      [], ["Store",`"${meta.store||""}"`], ["Date",`"${meta.date||""}"`], ["Total",`"${meta.total||""}"`],
    ];
    const csv  = rows.map(r=>r.join(",")).join("\n");
    const blob = new Blob([csv], {type:"text/csv;charset=utf-8;"});
    const url  = URL.createObjectURL(blob);
    const a    = Object.assign(document.createElement("a"), {href:url, download:`receipt_${Date.now()}.csv`});
    a.click(); URL.revokeObjectURL(url);
    setDownloaded(true); setTimeout(()=>setDownloaded(false), 3000);
  };

  const hasData = items.length > 0;

  return (
    <main className={styles.main}>
      {/* ── header ── */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <span className={styles.logoIcon}>◈</span>
            <span className={styles.logoText}>RECPT</span>
          </div>
          <div className={styles.badge}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
            Google Document AI
          </div>
        </div>
      </header>

      <div className={styles.layout}>
        {/* ── sidebar ── */}
        <aside className={styles.sidebar}>
          <div className={styles.sidebarInner}>
            <div className={styles.sectionLabel}>01 — INPUT</div>

            <div
              className={`${styles.dropzone} ${dragOver?styles.dragOver:""} ${file?styles.hasFile:""}`}
              onDragOver={e=>{e.preventDefault();setDragOver(true);}}
              onDragLeave={()=>setDragOver(false)}
              onDrop={handleDrop}
              onClick={()=>fileInputRef.current?.click()}
            >
              <input ref={fileInputRef} type="file" accept="image/*,.pdf"
                style={{display:"none"}} onChange={e=>handleFile(e.target.files[0])}/>

              {preview && preview!=="pdf" ? (
                <div className={styles.previewWrap}>
                  <img src={preview} alt="Receipt" className={styles.previewImg}/>
                  <div className={styles.previewOverlay}>Change file</div>
                </div>
              ) : preview==="pdf" ? (
                <div className={styles.pdfPreview}>
                  <span className={styles.pdfIcon}>PDF</span>
                  <span className={styles.pdfName}>{file?.name}</span>
                  <span className={styles.pdfChange}>Click to change</span>
                </div>
              ) : (
                <div className={styles.dropContent}>
                  <div className={styles.dropIconWrap}>
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                    </svg>
                  </div>
                  <p className={styles.dropTitle}>Drop receipt here</p>
                  <p className={styles.dropSub}>JPG · PNG · WEBP · PDF · max 20 MB</p>
                </div>
              )}
            </div>

            {error && (
              <div className={styles.errorBox}>
                <span>●</span> {error}
              </div>
            )}

            <button className={styles.extractBtn} onClick={handleExtract} disabled={!file||loading}>
              {loading
                ? <><span className={styles.spinner}/> Parsing with Document AI…</>
                : <><span>Extract data</span><span>→</span></>}
            </button>

            {confidence != null && (
              <div className={styles.confidenceBar}>
                <div className={styles.confidenceLabel}>
                  <span>Confidence</span>
                  <span style={{color: confidence>80?"var(--green)":confidence>50?"var(--accent)":"var(--red)"}}>
                    {confidence}%
                  </span>
                </div>
                <div className={styles.confidenceTrack}>
                  <div className={styles.confidenceFill}
                    style={{
                      width:`${confidence}%`,
                      background: confidence>80?"var(--green)":confidence>50?"var(--accent)":"var(--red)"
                    }}/>
                </div>
              </div>
            )}

            {hasData && (
              <div className={styles.metaPanel}>
                <div className={styles.sectionLabel} style={{marginTop:0}}>Receipt info</div>
                {[{key:"store",label:"Merchant"},{key:"date",label:"Date"},{key:"total",label:"Total"}]
                  .map(({key,label}) => (
                  <div key={key} className={styles.metaRow}>
                    <span className={styles.metaLabel}>{label}</span>
                    <input className={styles.metaInput} value={meta[key]}
                      onChange={e=>setMeta(m=>({...m,[key]:e.target.value}))} placeholder="—"/>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* ── content ── */}
        <section className={styles.content}>
          {!hasData && !loading && (
            <div className={styles.emptyState}>
              <div className={styles.emptyGrid} aria-hidden>
                {Array.from({length:48}).map((_,i)=><div key={i} className={styles.emptyCell}/>)}
              </div>
              <div className={styles.emptyCenter}>
                <p className={styles.emptyTitle}>No data yet</p>
                <p className={styles.emptySub}>Upload a receipt and click Extract</p>
              </div>
            </div>
          )}

          {loading && (
            <div className={styles.loadingState}>
              <div className={styles.loadingRing}><div className={styles.loadingRingInner}/></div>
              <p className={styles.loadingText}>Sending to Google Document AI…</p>
            </div>
          )}

          {hasData && !loading && (
            <div className={styles.tableWrap}>
              <div className={styles.tableHeader}>
                <div className={styles.sectionLabel}>02 — EXTRACTED DATA</div>
                <div className={styles.tableActions}>
                  <button className={styles.addRowBtn} onClick={addRow}>+ Add row</button>
                  <button
                    className={`${styles.downloadBtn} ${downloaded?styles.downloaded:""}`}
                    onClick={downloadCSV}>
                    {downloaded ? "✓ Downloaded" : "↓ Export CSV"}
                  </button>
                </div>
              </div>

              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th className={styles.thNum}>#</th>
                      <th>Description</th>
                      <th className={styles.thNum}>Qty</th>
                      <th className={styles.thPrice}>Unit price</th>
                      <th className={styles.thPrice}>Total</th>
                      <th className={styles.thAction}/>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item,i) => (
                      <tr key={item.id} className={styles.tr}>
                        <td className={styles.tdNum}>{i+1}</td>
                        <td><input className={styles.cellInput} value={item.description}
                          onChange={e=>updateItem(item.id,"description",e.target.value)}/></td>
                        <td><input className={`${styles.cellInput} ${styles.center}`} value={item.quantity}
                          onChange={e=>updateItem(item.id,"quantity",e.target.value)}/></td>
                        <td><input className={`${styles.cellInput} ${styles.right}`} value={item.unit_price}
                          onChange={e=>updateItem(item.id,"unit_price",e.target.value)}/></td>
                        <td><input className={`${styles.cellInput} ${styles.right} ${styles.totalCell}`} value={item.total}
                          onChange={e=>updateItem(item.id,"total",e.target.value)}/></td>
                        <td className={styles.tdAction}>
                          <button className={styles.deleteBtn} onClick={()=>deleteRow(item.id)}>×</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.tableFoot}>
                <span className={styles.rowCount}>{items.length} item{items.length!==1?"s":""}</span>
                <span className={styles.footHint}>Click any cell to edit</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
