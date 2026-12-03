import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import mongoose, {connection, mongo, Types} from 'mongoose';
import {Category, DictionaryEntry} from '../src/models';
import {topicImages} from '../src/services/learning.service';

vi.mock('node:fs', async () => ({...await vi.importActual<typeof import('node:fs')>('node:fs'),
  readdirSync:vi.fn(() => ['a'.repeat(64) + '-1.jpg']),
}));
const firstImage = '/sign-media/' + 'a'.repeat(64) + '-1.jpg';
// tests/setup.ts validates and assigns this per-file disposable database before imports.
beforeAll(async () => {await mongoose.connect(process.env.MONGODB_URI!, {monitorCommands:true});});
afterAll(async () => {await mongoose.disconnect();});

it('loads 3501 topic cover candidates in one Mongo round trip, including a late usable cover', async () => {
  const topic = await Category.create({name:'Cover budget',slug:'v111-cover-budget',status:'ACTIVE'});
  const owner = new Types.ObjectId();
  await DictionaryEntry.insertMany(Array.from({length:3501}, (_, index) => ({
    word:`Cover candidate ${index}`,definition:'Cover budget fixture',categoryId:topic._id,createdBy:owner,
    status:'PUBLISHED',videoUrl:'https://example.invalid/no-video.mp4',
    ...(index === 3500 ? {thumbnailUrl:firstImage} : {}),
  })));
  const client = connection.getClient();
  const commands: string[] = [];
  const record = ({commandName, command}: mongo.CommandStartedEvent) => {
    if ((commandName === 'find' && command.find === DictionaryEntry.collection.name) ||
        (commandName === 'getMore' && command.collection === DictionaryEntry.collection.name)) commands.push(commandName);
  };
  client.on('commandStarted', record);
  try {
    expect((await topicImages([topic._id])).get(String(topic._id))).toBe(firstImage);
    expect(commands).toEqual(['find']);
  } finally {
    client.off('commandStarted', record);
  }
});
