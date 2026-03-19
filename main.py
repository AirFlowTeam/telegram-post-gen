from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from typing import Optional
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
import agent

limiter = Limiter(key_func=get_remote_address)
app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def root():
    return FileResponse("static/index.html")


class StartRequest(BaseModel):
    context: str = Field(max_length=5000)
    style: str = Field(max_length=50)
    length: str = Field(max_length=20)
    examples: Optional[str] = Field(default="", max_length=8000)


class HooksRequest(BaseModel):
    context: str = Field(max_length=5000)
    style: str = Field(max_length=50)
    length: str = Field(max_length=20)
    answers: str = Field(max_length=3000)
    need_research: bool
    examples: Optional[str] = Field(default="", max_length=8000)
    provided_research: Optional[str] = Field(default="", max_length=10000)


class GenerateRequest(BaseModel):
    context: str = Field(max_length=5000)
    style: str = Field(max_length=50)
    length: str = Field(max_length=20)
    answers: str = Field(max_length=3000)
    hook: str = Field(max_length=1000)
    research: Optional[str] = Field(default="", max_length=10000)
    use_emoji: bool = False
    examples: Optional[str] = Field(default="", max_length=8000)
    use_formatting: bool = False


class RefineRequest(BaseModel):
    post: str = Field(max_length=5000)
    instruction: str = Field(max_length=1000)


@app.post("/api/start")
@limiter.limit("20/minute")
async def start(request: Request, req: StartRequest):
    try:
        questions = await agent.get_clarifying_questions(req.context, req.style, req.length)
        return {"questions": questions}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/hooks")
@limiter.limit("10/minute")
async def hooks(request: Request, req: HooksRequest):
    try:
        if req.provided_research:
            research = req.provided_research
        elif req.need_research:
            research = await agent.do_research(req.context, req.answers)
        else:
            research = ""

        hooks_list = await agent.get_hooks(req.context, req.style, req.answers, research, req.examples or "")
        return {"hooks": hooks_list, "research": research}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/generate")
@limiter.limit("10/minute")
async def generate(request: Request, req: GenerateRequest):
    return StreamingResponse(
        agent.stream_generate_post(
            req.context,
            req.style,
            req.length,
            req.answers,
            req.hook,
            req.research or "",
            req.use_emoji,
            req.examples or "",
            req.use_formatting,
        ),
        media_type="text/plain",
    )


@app.post("/api/refine")
@limiter.limit("15/minute")
async def refine(request: Request, req: RefineRequest):
    return StreamingResponse(
        agent.stream_refine_post(req.post, req.instruction),
        media_type="text/plain",
    )
