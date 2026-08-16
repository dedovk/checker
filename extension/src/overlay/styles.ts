export const OVERLAY_STYLES = `
  :host { all: initial; }
  .panel {
    position: fixed; right: 20px; top: 88px; z-index: 2147483647;
    width: 350px; max-height: calc(100vh - 110px); overflow-y: auto; box-sizing: border-box; padding: 16px;
    border: 1px solid #d7dce3; border-radius: 14px;
    background: #fff; color: #172033; box-shadow: 0 14px 38px rgba(20, 29, 46, .2);
    font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .header, .footer, .service-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .header { font-size: 16px; margin-bottom: 4px; }
  .buyer-block + .buyer-block { margin-top: 14px; padding-top: 14px; border-top: 1px solid #dfe3e8; }
  .buyer-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; color: #172033; }
  .buyer-heading span, .loading-contacts { color: #687386; font-size: 12px; }
  .loading-contacts { display: grid; gap: 3px; margin-top: 8px; }
  .icon { border: 0; background: transparent; color: #687386; font-size: 20px; cursor: pointer; }
  .service { padding: 11px 12px; margin-top: 8px; border-radius: 10px; border: 1px solid #e5e8ed; background: #f8fafc; }
  .service-title { justify-content: flex-start; }
  .service-link { display: inline-flex; align-items: center; gap: 5px; color: inherit; text-decoration: none; }
  .service-link:hover, .service-link:focus { color: #1f5fd4; text-decoration: underline; }
  .service-link span { color: #687386; font-size: 12px; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: #8791a3; }
  .success { border-color: #b9e3ca; background: #f0fbf4; } .success .dot { background: #16834b; }
  .warning { border-color: #f1d59a; background: #fff9eb; } .warning .dot { background: #d58a00; }
  .danger { border-color: #f1b9b9; background: #fff3f3; } .danger .dot { background: #d73535; }
  .message { margin-top: 5px; }
  .details { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
  .details span { padding: 3px 7px; border-radius: 20px; background: rgba(255,255,255,.8); font-size: 12px; }
  .service-details { margin-top: 9px; border-top: 1px solid rgba(104,115,134,.22); padding-top: 7px; }
  .service-details summary { color: #315b9a; cursor: pointer; font-weight: 600; user-select: none; }
  .detail-list { display: grid; gap: 3px; margin-top: 7px; color: #465267; font-size: 12px; }
  .categories { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 7px; font-size: 12px; }
  .categories strong { flex-basis: 100%; color: #465267; }
  .categories span { padding: 3px 7px; border-radius: 20px; background: rgba(255,255,255,.8); }
  .loading, .notice, .error { padding: 12px 0; }
  .loading span { display: inline-block; width: 10px; height: 10px; border: 2px solid #b7c0ce; border-top-color: #2463eb; border-radius: 50%; animation: spin .8s linear infinite; }
  .error { color: #b42318; }
  .footer { margin-top: 12px; }
  .footer button, .manual button { border: 0; border-radius: 8px; padding: 7px 10px; background: #1f5fd4; color: white; cursor: pointer; }
  .partial { color: #9a6700; font-size: 12px; }
  .cached { color: #526173; font-size: 12px; }
  .result-meta { display: flex; flex-direction: column; gap: 2px; }
  .manual { display: flex; gap: 6px; }
  .manual input { min-width: 0; flex: 1; padding: 7px 9px; border: 1px solid #cbd2dc; border-radius: 8px; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;
