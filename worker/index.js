import { handleGet, handlePost } from "./rooms.js";
import { handleChangeSide } from "./change-side.js";
import { cleanupOldRooms, decorateRoomResponse } from "./lifecycle.js";
import { secureResponse, securityGate } from "./security.js";
import { attachRequestId, healthResponse, logError, logRequest, requestContext } from "./observability.js";
import { handleHistory, recordCompletedGame } from "./history.js";
import { handleAdjudication } from "./adjudication.js";
import { RoomRealtime, handleRealtime, notifyRoom } from './realtime.js';
import { handleClock } from './clock.js';
import { handleWatch } from './spectator.js';
import { methodNotAllowed } from './shared.js';

export { RoomRealtime };

async function roomResponse(request, env, handler) {
  const response = await handler(request, env);
  const decorated = await decorateRoomResponse(request, env, response);
  if (request.method === 'POST' && decorated.ok) {
    const data = await decorated.clone().json();
    if (data.roomId) {
      if (!env.__requestContext.finishedRoom) await notifyRoom(env, data.roomId, data.revision, 'room-mutation');
    }
  }
  return decorated;
}
async function adjudicationResponse(request, env) {
  const response = await handleAdjudication(request, env);
  if (response.ok && !env.__requestContext.finishedRoom) {
    const { roomId, revision } = await response.clone().json();
    await notifyRoom(env, roomId, revision, 'adjudication');
  }
  return response;
}
async function clockResponse(request, env) {
  const response = await handleClock(request, env);
  if (response.ok && request.method === 'POST') {
    const { roomId, revision } = await response.clone().json();
    await notifyRoom(env, roomId, revision, 'clock-config');
  }
  return response;
}
function withStaticCachePolicy(request,response){if(!response?.ok||request.method!=='GET')return response;const url=new URL(request.url);if(url.pathname.startsWith('/api/'))return response;const headers=new Headers(response.headers),path=url.pathname;if(path==='/version.json')headers.set('Cache-Control','no-store');else if(path==='/'||path==='/index.html'||path==='/sw.js'||path==='/manifest.webmanifest')headers.set('Cache-Control','public, max-age=0, must-revalidate');else if(/\.(?:js|css|svg|png|ico|webp|woff2?)$/i.test(path))headers.set('Cache-Control','public, max-age=3600, stale-while-revalidate=86400');return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
async function route(request,env){
  const blocked=await securityGate(request,env.__requestContext);if(blocked)return blocked;const url=new URL(request.url);
  if(url.pathname==='/api/health')return healthResponse(request,env);
  if(url.pathname==='/api/realtime')return request.method==='GET'?handleRealtime(request,env):methodNotAllowed();
  if(url.pathname==='/api/watch')return request.method==='GET'?handleWatch(request,env):methodNotAllowed();
  if(url.pathname==='/api/history')return request.method==='GET'?handleHistory(request,env):methodNotAllowed();
  if(url.pathname==='/api/adjudication')return request.method==='POST'?adjudicationResponse(request,env):methodNotAllowed();
  if(url.pathname==='/api/clock')return ['GET','POST'].includes(request.method)?clockResponse(request,env):methodNotAllowed();
  if(url.pathname==='/api/rooms'){if(request.method==='GET')return roomResponse(request,env,handleGet);if(request.method==='POST')return roomResponse(request,env,handlePost);return methodNotAllowed();}
  if(url.pathname==='/api/change-side')return request.method==='POST'?roomResponse(request,env,handleChangeSide):methodNotAllowed();
  return env.ASSETS.fetch(request);
}
export default {
  async fetch(request, env) {
    const context = requestContext(request);
    const scopedEnv = Object.create(env);
    scopedEnv.__requestContext = {};
    let response;
    try {
      response = await route(request, scopedEnv);
    } catch (error) {
      logError(context, error);
      response = Response.json({ error: '服務暫時無法處理此請求', requestId: context.id },
        { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
    const finished = scopedEnv.__requestContext.finishedRoom;
    if (finished) {
      // A committed result remains final even if history storage is unavailable.
      try { await recordCompletedGame(env.DB, finished.room_id, finished); }
      catch (error) { logError(context, error); }
      await notifyRoom(env, finished.room_id, finished.revision, JSON.parse(finished.state).result.type);
    }
    response = attachRequestId(secureResponse(withStaticCachePolicy(request, response)), context.id);
    logRequest(context, response);
    return response;
  },
  async scheduled(_controller, env, ctx) { ctx.waitUntil(cleanupOldRooms(env.DB)); }
};
