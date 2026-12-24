const a=/dark|black|fiord|imagery|satellite/i,i=/^(blank|none)$/i;function n(r,t){return r===void 0||typeof r=="string"&&i.test(r)?t:a.test(typeof r=="string"?r:JSON.stringify(r))}export{n as d};
