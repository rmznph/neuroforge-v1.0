FROM python:3.13-slim
WORKDIR /srv
COPY neural_spec/ /tmp/neural_spec/
COPY backend/ ./
RUN pip install --no-cache-dir /tmp/neural_spec . && rm -r /tmp/neural_spec
RUN useradd --system neuroforge
USER neuroforge
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
