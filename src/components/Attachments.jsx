import React, { useEffect, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { useT, useUI, useWsEvent } from '../hooks'

export default function Attachments ({ ws, pageId }) {
  const t = useT()
  const ui = useUI()
  useWsEvent(ws, ['status', 'change'])
  const project = ws.project.id
  const actions = async action => {
    try { await ws.saveNow(); await action() } catch (error) { ui.toast(error.message) }
  }
  const preview = id => actions(async () => {
    const { type, data } = await window.nbb.previewAttachment(project, id)
    ui.openModal(close => <AttachmentPreview close={close} type={type} data={data} />)
  })
  const files = [...ws.attachments].filter(([, item]) => item.page === pageId)
  return <details className="attachments">
    <summary><Paperclip size={14} /> {t('secure.attachments')}{files.length ? ' (' + files.length + ')' : ''}</summary>
    <div className="srow">
      <button className="btn small" onClick={() => actions(() => window.nbb.attach(project, pageId))}>{t('secure.attach')}</button>
    </div>
    {files.map(([id, item]) => {
      const available = true
      const transfer = ws.status.transfers.find(download => download.hash === item.hash)
      return <div className="srow" key={id}>
        <span>{item.name} <span className="dim small">· {(item.size / 1024).toFixed(1)} KB</span></span>
        {transfer ? <progress aria-label={item.name} value={transfer.offset} max={transfer.size} />
          : available ? <div className="row">
            {/\.(png|jpe?g|gif|webp)$/i.test(item.name) && item.size <= 4 * 1024 * 1024 && <button className="btn small" onClick={() => preview(id)}>{t('secure.preview')}</button>}
            <button className="btn small" onClick={() => actions(() => window.nbb.exportAttachment(project, id))}>{t('secure.saveAttachment')}</button>
          </div>
            : <span className="dim small">{t('secure.waitingBlob')}</span>}
      </div>
    })}
  </details>
}

function AttachmentPreview ({ type, data, close }) {
  const t = useT()
  const [url, setUrl] = useState(null)
  useEffect(() => {
    const blob = URL.createObjectURL(new Blob([data], { type }))
    setUrl(blob)
    return () => URL.revokeObjectURL(blob)
  }, [type, data])
  return <><h2>{t('secure.preview')}</h2>{url && <img alt={t('secure.preview')} src={url} style={{ maxWidth: '100%', maxHeight: '60vh' }} />}
    <button className="btn" onClick={close}>{t('common.close')}</button></>
}
