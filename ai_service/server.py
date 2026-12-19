"""Independent camera AI service. No MongoDB or Node backend dependency."""
import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import os
from pathlib import Path
import secrets
from fastapi import FastAPI,HTTPException,WebSocket,WebSocketDisconnect,Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel,Field
from .protocol import CaptureSegments,decode_frame,read_header,read_live_observation
from .language import compose
from .latest_frame import LatestFrameMailbox

DEFAULT_ORIGINS=','.join(f'http://{host}:{port}' for host in ('localhost','127.0.0.1') for port in (8080,3000,3001))
ORIGINS=[x.strip() for x in os.getenv('AI_ALLOWED_ORIGINS',DEFAULT_ORIGINS).split(',') if x.strip()]

def authorized(token):
    expected=os.getenv('AI_UPSTREAM_TOKEN') or os.getenv('AI_SERVICE_TOKEN','')
    return not expected or secrets.compare_digest(str(token).encode('utf-8'),expected.encode('utf-8'))

@asynccontextmanager
async def lifespan(app):
    from .engine import Engine
    from .model_selection import resolve_selection
    selection=await asyncio.to_thread(resolve_selection,os.getenv('SIGNVOICE_MODEL_DIR') or None)
    app.state.engine=await asyncio.to_thread(Engine,selection['model_dir'])
    app.state.clients=0
    app.state.max_clients=int(os.getenv('AI_MAX_SESSIONS','1'))
    if not 1<=app.state.max_clients<=2:raise ValueError('AI_MAX_SESSIONS must be 1..2')
    try:yield
    finally:
        close=getattr(app.state.engine,'close',None)
        if callable(close):await asyncio.to_thread(close)

app=FastAPI(title='SignVoice Camera AI',version='1.0.0',lifespan=lifespan)

@app.middleware('http')
async def upstream_auth(request,call_next):
    if (os.getenv('AI_UPSTREAM_TOKEN') and request.url.path!='/health' and
            not authorized(request.headers.get('authorization','').removeprefix('Bearer '))):
        return JSONResponse({'detail':'Invalid AI service token'},status_code=401)
    return await call_next(request)

# Keep CORS outermost so its preflight policy remains independent of credentials.
app.add_middleware(CORSMiddleware,allow_origins=ORIGINS,allow_methods=['GET','POST'],allow_headers=['Content-Type','Authorization'])

@app.get('/health')
async def health(request:Request):
    info=app.state.engine.info()
    return {'ready':info['ready']} if (os.getenv('AI_UPSTREAM_TOKEN') and
        not authorized(request.headers.get('authorization','').removeprefix('Bearer '))) else info

class ComposeRequest(BaseModel):
    words:list[str]=Field(max_length=120)

@app.post('/v1/compose')
async def sentence(body:ComposeRequest,request:Request):
    if not authorized(request.headers.get('authorization','').removeprefix('Bearer ')):raise HTTPException(401,'Invalid AI service token')
    if any(len(w)>100 or not w.strip() for w in body.words):raise HTTPException(422,'Invalid words')
    return await compose(body.words)

@app.websocket('/v1/stream')
async def stream(ws:WebSocket):
    upstream=bool(os.getenv('AI_UPSTREAM_TOKEN'))
    if upstream and not authorized(ws.headers.get('authorization','').removeprefix('Bearer ')):
        await ws.close(code=1008);return
    origin=ws.headers.get('origin')
    if origin and origin not in ORIGINS:
        await ws.close(code=1008);return
    await ws.accept()
    session=None;pool=None;counted=False
    try:
        # Reserve before waiting for hello: idle handshakes cannot bypass the limit.
        if app.state.clients>=app.state.max_clients:
            await ws.close(code=1013,reason='AI service is busy');return
        app.state.clients+=1;counted=True
        hello=await asyncio.wait_for(ws.receive_json(),timeout=10.)
        if not upstream and not authorized(hello.get('token','')):
            await ws.close(code=1008,reason='Invalid token');return
        mode=hello.get('mode','words')
        if mode not in ('words','letters','digits','all'):raise ValueError('Invalid recognition mode')
        # One owner thread for each MediaPipe session; no detector state crosses clients.
        pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix='signvoice-stream')
        loop=asyncio.get_running_loop()
        # Old clients may retain vision=True in preferences. Camera recognition
        # now always uses the trained model directly, without an LM veto.
        session=await loop.run_in_executor(pool,app.state.engine.session,mode,False)
        diagnostic = hello.get('diagnostic') is True
        diagnostic_identity = None
        if diagnostic:
            from .diagnostic_replay import identity
            session.worker.enable_diagnostics()
            if mode=='words' and app.state.engine.info().get('word_engine')=='gesturesign_208':
                diagnostic_identity=dict(mode=mode,word_engine='gesturesign_208',
                    model_sha256=app.state.engine.info()['word_model_sha256'],feature_version=2)
            else:diagnostic_identity = identity(app.state.engine, mode)
        await ws.send_json({**app.state.engine.info(), 'type':'ready', 'segment_control':mode=='words',
                            'worker_identity':diagnostic_identity})
        segments=CaptureSegments()
        mailbox=LatestFrameMailbox();observations=LatestFrameMailbox();send_lock=asyncio.Lock()
        recognition_ready=asyncio.Event();last_publication=-1
        session.worker.on_update=lambda:loop.call_soon_threadsafe(recognition_ready.set)
        async def send(data):
            nonlocal last_publication
            async with send_lock:
                if data.get('type')=='result':
                    if data.get('segment_id')!=segments.active:return
                    publication=data.get('publication',0)
                    if publication<=last_publication:return
                    last_publication=publication
                    if diagnostic:
                        data = {**data, 'worker_diagnostic': session.worker.drain_diagnostics(),
                                'dropped_observations': observations.dropped}
                await ws.send_json(data)
        def process(packet):
            return session.process(*decode_frame(packet))
        async def submit(box, sample, handler, receipt):
            if segments.active is None:
                box.offer(sample)
                await send(receipt)
                return
            # Ordered backpressure for explicit captures. Neither a newer sample
            # nor segment_end can overtake an acknowledged frame or XYZ packet.
            await send({**receipt,'segment_id':segments.active})
            result=await loop.run_in_executor(pool,handler,sample)
            if result is not None:
                await send({**result,'segment_id':segments.active,'dropped_frames':mailbox.dropped})
        async def receive_frames():
            previous_stamp=-1.;previous_sequence=-1
            while True:
                incoming=await asyncio.wait_for(ws.receive(),timeout=35.)
                if incoming['type']=='websocket.disconnect':raise WebSocketDisconnect(incoming.get('code',1000))
                if incoming.get('text') is not None:
                    if len(incoming['text'].encode('utf-8'))>16384:
                        raise ValueError('Unsupported live observation message')
                    message=json.loads(incoming['text'])
                    if not segments.accept(message):continue
                    if message.get('type') in ('segment_start','segment_end'):
                        if mode!='words':raise ValueError('Segments require word mode')
                        if message['type']=='segment_start':
                            mailbox.discard();observations.discard()
                            previous_stamp=previous_sequence=-1
                            await loop.run_in_executor(pool,session.start_segment)
                        else:
                            result=await loop.run_in_executor(pool,session.end_segment)
                            await send(dict(type='segment_result',segment_id=message['segment_id'],**result))
                        continue
                    meta=read_live_observation(message,app.state.engine.info()['hand_model_sha256'])
                    await submit(observations,meta,session.observe,dict(type='observation_received',timestamp_ms=meta['timestamp_ms']))
                    continue
                packet=incoming.get('bytes')
                if packet is None:raise ValueError('Expected a camera packet')
                meta,_=read_header(packet)
                if not segments.accepts_sample(meta):continue
                stamp=float(meta['timestamp_ms']);sequence=int(meta['sequence'])
                if stamp<=previous_stamp or sequence<=previous_sequence:raise ValueError('Frame timestamps and sequences must strictly increase')
                previous_stamp=stamp;previous_sequence=sequence
                await submit(mailbox,packet,process,dict(type='frame_received',sequence=sequence))
        async def process_frames():
            while True:
                packet=await mailbox.get()
                result=await loop.run_in_executor(pool,process,packet)
                result['dropped_frames']=mailbox.dropped
                await send(result)
        async def publish_recognition():
            while True:
                await recognition_ready.wait();recognition_ready.clear()
                if segments.active is not None:continue
                result=await loop.run_in_executor(pool,session.recognition_update)
                if result is not None:
                    result['dropped_frames']=mailbox.dropped
                    await send(result)
        async def process_observations():
            while True:
                meta=await observations.get()
                result=await loop.run_in_executor(pool,session.observe,meta)
                if result is not None:
                    result['dropped_frames']=mailbox.dropped
                    await send(result)
        tasks=[asyncio.create_task(receive_frames()),asyncio.create_task(process_frames()),
               asyncio.create_task(publish_recognition()),asyncio.create_task(process_observations())]
        try:
            done,_=await asyncio.wait(tasks,return_when=asyncio.FIRST_EXCEPTION)
            for task in done:task.result()
        finally:
            session.worker.on_update=None
            for task in tasks:task.cancel()
            await asyncio.gather(*tasks,return_exceptions=True)
    except WebSocketDisconnect:pass
    except (ValueError,KeyError,TypeError,TimeoutError) as exc:
        try:
            await ws.send_json(dict(type='error',message=str(exc)[:180]));await ws.close(code=1008)
        except RuntimeError:pass
    except Exception:
        import logging
        logging.exception('Camera session failed')
        try:
            await ws.send_json(dict(type='error',message='Service AI gặp lỗi; hãy thử kết nối lại.'));await ws.close(code=1011)
        except RuntimeError:pass
    finally:
        if session is not None and pool is not None:
            await asyncio.get_running_loop().run_in_executor(pool,session.close)
        if pool:pool.shutdown(wait=False,cancel_futures=True)
        if counted:app.state.clients-=1
