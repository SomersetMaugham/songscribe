"""새 프로세스에서 음원 하나를 스템으로 나눈다.

프로세스가 뜰 때마다 읽으므로 분리에 필요한 것만 가져온다.
"""

import os

import torch
from moseca.api.service.demucs_runner import separator


def separate(*args):
    """메모리는 동시에 푸는 조각 수가, 속도는 스레드 수가 정한다. 조각만 하나로 묶는다."""
    threads = os.cpu_count() or 1
    os.cpu_count = lambda: 1
    torch.set_num_threads(threads)
    separator(*args)
