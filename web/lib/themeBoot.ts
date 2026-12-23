const KEY = "mycareos.settings";

/** Inline script for <head>: applies the saved theme before first paint, so dark mode never flashes. */
export const THEME_BOOT = `try{var s=JSON.parse(localStorage.getItem("${KEY}")||"{}");var d=document.documentElement;d.dataset.theme=s.theme||"system";d.dataset.motion=s.reduceMotion?"reduce":"full"}catch(e){document.documentElement.dataset.theme="system"}`;
