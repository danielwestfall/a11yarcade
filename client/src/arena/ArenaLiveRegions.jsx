// Live regions the arena announcer writes into. Render once per arena game.
export default function ArenaLiveRegions({ politeRef, assertiveRef }) {
  return (
    <>
      <div ref={politeRef} className="arena-live" role="status" aria-live="polite" aria-atomic="true" />
      <div ref={assertiveRef} className="arena-live" role="alert" aria-live="assertive" aria-atomic="true" />
    </>
  );
}
