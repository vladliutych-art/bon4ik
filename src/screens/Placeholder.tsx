export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div className="screen">
      <header style={{ padding: '16px 16px 10px' }}>
        <h1 className="h1">{title}</h1>
      </header>
      <div className="scroll" style={{ padding: '0 16px' }}>
        <div className="card" style={{ marginTop: 8 }}>
          <span className="pill-demo">СКОРО</span>
          <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.5, color: '#c9ced6' }}>{text}</p>
        </div>
      </div>
    </div>
  );
}
