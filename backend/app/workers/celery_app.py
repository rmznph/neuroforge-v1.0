from celery import Celery

from app.core.config import get_settings
from app.workers.local import LocalTask

celery_app = Celery(
    "neuroforge",
    include=["app.workers.tasks", "app.workers.training"],
    task_cls=LocalTask if get_settings().data_dir else None,
)
celery_app.conf.update(
    broker_url=get_settings().redis_url,
    # Results live in the database.
    task_ignore_result=True,
    # A task whose worker was shut down is delivered again.
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=300,
    task_time_limit=330,
    # Training may take days, so it has its own queue and does not hold up short tasks.
    task_routes={"app.workers.training.*": {"queue": "training"}},
    # Return memory after large files.
    worker_max_tasks_per_child=20,
    broker_connection_retry_on_startup=True,
    task_publish_retry_policy={"max_retries": 1},
    broker_transport_options={"socket_connect_timeout": 3},
)
