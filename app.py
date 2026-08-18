import torch
from transformers import T5ForConditionalGeneration, T5Tokenizer
import re

from fastapi import FastAPI, Request
from pydantic import BaseModel
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware

# Initializing the FastAPI app
app = FastAPI(
    title='Text Summarizer',
    description='Text Summarization using T5 transformer',
    version='1.0'
)

# Enable CORS for browser requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Model and Tokenizer loading
model_path = "./saved_summary_model"
try:
    print("Loading T5 model from ./saved_summary_model...")
    model = T5ForConditionalGeneration.from_pretrained(model_path)
    tokenizer = T5Tokenizer.from_pretrained(model_path)
    print("Model loaded successfully!")
except Exception as e:
    print(f"Loading local model warning: {e}. Falling back to t5-small...")
    model = T5ForConditionalGeneration.from_pretrained("t5-small")
    tokenizer = T5Tokenizer.from_pretrained("t5-small")

# Device configuration
if torch.backends.mps.is_available():
    device = 'mps'
elif torch.cuda.is_available():
    device = 'cuda'
else:
    device = 'cpu'

model.to(device)

# Input schema for dialogue
class DialogueInput(BaseModel):
    dialogue: str

# Cleaning the data
def clean_data(text: str) -> str:
    text = re.sub(r"\r\n", " ", text) # lines
    text = re.sub(r"\s+", " ", text) # spaces
    text = re.sub(r"<.*?>", " ", text) # html tags <p> <h1> etc.
    text = text.strip().lower()
    return text

# Summarize Function
def summarize_dialogue(dialogue: str) -> str:
    dialogue = clean_data(dialogue)

    # Tokenize
    inputs = tokenizer(
        dialogue,
        padding='max_length',
        max_length=512,
        truncation=True,
        return_tensors='pt'
    )

    # Generate summary token IDs
    target = model.generate(
        input_ids=inputs['input_ids'].to(device),
        attention_mask=inputs['attention_mask'].to(device),
        max_length=128,
        num_beams=4,
        early_stopping=True
    )

    # Decoding
    summary = tokenizer.decode(target[0], skip_special_tokens=True)
    return summary

# API Endpoints
@app.post("/summarize/")
async def summarize(dialogue_input: DialogueInput):
    summary = summarize_dialogue(dialogue_input.dialogue)
    return {"summary": summary}

# Serve the HTML frontend
@app.get("/")
async def home():
    return FileResponse("index.html")

# Serve CSS and JS files
app.mount("/", StaticFiles(directory=".", html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)