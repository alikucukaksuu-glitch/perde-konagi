const apex = "perdekonagi.com";
const canonical = "www.perdekonagi.com";
const preview = "perde-konagi-guvenli-1406783.alikucukaksuu.workers.dev";

function canonicalDestination(url) {
  if (url.hostname !== apex && (url.hostname !== canonical || url.protocol !== "http:")) return null;
  url.hostname = canonical;
  url.port = "";
  url.protocol = "https:";
  if (url.pathname === "/magaza" || url.pathname === "/erp") url.pathname += "/";
  return url;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === preview && url.protocol === "http:") {
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url, 308);
    }
    if (url.hostname === preview && (request.method === "GET" || request.method === "HEAD")) {
      const probe = /^\/__cutover-check\/apex\/(magaza|erp)$/.exec(url.pathname);
      if (probe) {
        const simulated = new URL("https://" + apex + "/" + probe[1]);
        simulated.search = url.search;
        return new Response(null, { status: 308, headers: {
          location: canonicalDestination(simulated).href,
          "cache-control": "no-store",
          "x-robots-tag": "noindex"
        } });
      }
    }
    const destination = canonicalDestination(url);
    if (destination) return Response.redirect(destination, 308);
    if (url.pathname === "/magaza" || url.pathname === "/erp") {
      url.pathname += "/";
      return Response.redirect(url, 301);
    }
    if (url.pathname === "/" || url.pathname === "/magaza/" || url.pathname === "/erp/") {
      url.pathname += "index.html";
      return env.ASSETS.fetch(new Request(url, request));
    }
    const response = await env.ASSETS.fetch(request);
    if ((url.pathname === "/magaza/order-new.html" || url.pathname === "/magaza/order-new.js") && response.ok) {
      const headers = new Headers(response.headers);
      headers.set("cache-control", "no-store");
      return new Response(response.body, { status: response.status, headers });
    }
    return response;
  }
};
