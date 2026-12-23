"""Background tasks of the desktop application: threads instead of Redis and workers."""

import logging
from concurrent.futures import ThreadPoolExecutor

from celery import Task

logger = logging.getLogger(__name__)

# Like on a server, networks are trained one at a time and do not hold up short tasks.
_training = ThreadPoolExecutor(1, thread_name_prefix="training")
_other = ThreadPoolExecutor(2, thread_name_prefix="task")


class LocalTask(Task):
    abstract = True

    def _run_logged(self, args: tuple) -> None:
        try:
            self(*args)
        except Exception:
            logger.exception("%s failed", self.name)

    def apply_async(self, args=None, kwargs=None, **options):
        if self.app.conf.task_always_eager:
            return super().apply_async(args, kwargs, **options)
        is_training = self.name.startswith("app.workers.training.")
        return (_training if is_training else _other).submit(self._run_logged, tuple(args or ()))


def shutdown() -> None:
    """Forget the tasks that have not started. The database remembers them."""
    for pool in (_training, _other):
        pool.shutdown(wait=False, cancel_futures=True)
