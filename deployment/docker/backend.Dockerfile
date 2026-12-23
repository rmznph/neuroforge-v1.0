FROM python:3.13-slim AS backend
WORKDIR /srv
COPY neural_spec/ /tmp/packages/neural_spec/
COPY neural_core/ /tmp/packages/neural_core/
COPY backend/ ./
RUN pip install --no-cache-dir /tmp/packages/* . && rm -r /tmp/packages
RUN useradd --system neuroforge
USER neuroforge
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]

# The same code with the PyTorch engine. PyTorch is large, so only this image has it.
FROM python:3.13-slim AS trainer
WORKDIR /srv
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir torch --index-url "$TORCH_INDEX"
COPY neural_spec/ /tmp/packages/neural_spec/
COPY neural_core/ /tmp/packages/neural_core/
COPY pytorch_engine/ /tmp/packages/pytorch_engine/
COPY backend/ ./
RUN pip install --no-cache-dir /tmp/packages/* . && rm -r /tmp/packages
RUN useradd --system neuroforge
USER neuroforge
