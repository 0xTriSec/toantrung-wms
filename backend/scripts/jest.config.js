module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  roots: ['<rootDir>/data-import'],
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  collectCoverageFrom: ['<rootDir>/data-import/**/*.ts'],
  coverageDirectory: '../../coverage',
  testEnvironment: 'node',
};
