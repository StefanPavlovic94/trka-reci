import { MemoryRepository } from './memoryRepository';
import { runRepositoryContract } from './repository.contract';

runRepositoryContract('MemoryRepository', async () => ({ repo: new MemoryRepository() }));
