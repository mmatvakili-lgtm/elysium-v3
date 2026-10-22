/* Elysium v7 preview — shared runtime flags. Static mode: ?static (screenshots) or prefers-reduced-motion. */
(function(){
 const mq=matchMedia('(prefers-reduced-motion: reduce)');
 window.ELY={static:/[?&]static/.test(location.search),reduce:mq.matches,
  get still(){return this.static||this.reduce},
  get hidden(){return document.hidden}};
 mq.addEventListener?.('change',e=>{ELY.reduce=e.matches;document.dispatchEvent(new Event('ely:motion'))});
})();
