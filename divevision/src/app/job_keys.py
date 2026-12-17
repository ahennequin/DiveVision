"""Redis keys shared by the API and the worker, beyond arq's own."""


def requeue_count_key(photo_id: str) -> str:
    """How often the sweeper has re-queued a stuck photo."""
    return f"divevision:requeues:{photo_id}"
